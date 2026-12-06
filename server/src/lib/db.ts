/**
 * SQLite 访问层（node:sqlite，表结构见契约第八节）。
 *
 * 启动时初始化：建库目录 → 建表 → 建索引。趋势聚合不落表，
 * 在 GET /api/snapshots/:id 时实时从 repos 计算（契约第八节备注）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { PushRow, RawRepo, RepoRecord, SnapshotRow, WindowKey } from '../types.js';
import { DB_PATH } from './paths.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  windows TEXT NOT NULL,
  repo_count INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'github'
);

CREATE TABLE IF NOT EXISTS repos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL,
  full_name TEXT NOT NULL,
  stars INTEGER NOT NULL,
  forks INTEGER NOT NULL,
  language TEXT,
  description TEXT,
  url TEXT NOT NULL,
  topics TEXT,
  created_at TEXT,
  window TEXT NOT NULL,
  heat REAL NOT NULL DEFAULT 0,
  matched_trends TEXT
);

CREATE TABLE IF NOT EXISTS pushes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  snapshot_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL,
  format TEXT NOT NULL,
  error TEXT
);

CREATE INDEX IF NOT EXISTS idx_repos_snapshot ON repos(snapshot_id);
CREATE INDEX IF NOT EXISTS idx_repos_window ON repos(snapshot_id, window);
`;

interface SnapshotDbRow {
  id: number;
  created_at: string;
  windows: string;
  repo_count: number;
  source: string;
}

interface RepoDbRow {
  id: number;
  snapshot_id: number;
  full_name: string;
  stars: number;
  forks: number;
  language: string | null;
  description: string | null;
  url: string;
  topics: string | null;
  created_at: string | null;
  window: string;
  heat: number;
  matched_trends: string | null;
}

interface PushDbRow {
  id: number;
  snapshot_id: number;
  created_at: string;
  status: string;
  format: string;
  error: string | null;
}

let database: DatabaseSync | null = null;

/** 打开（并初始化）数据库，进程内单例。 */
export function getDb(): DatabaseSync {
  if (database) return database;

  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  // 旧版 repo_count 保存的是窗口行数。历史列表和新快照使用同一口径。
  if (db.prepare('PRAGMA user_version').get()?.user_version === 0) {
    db.exec(`BEGIN IMMEDIATE;
      UPDATE snapshots SET repo_count = (
        SELECT COUNT(DISTINCT lower(full_name)) FROM repos WHERE snapshot_id = snapshots.id
      );
      PRAGMA user_version = 1;
      COMMIT;`);
  }
  database = db;
  return db;
}

export function closeDb(): void {
  if (!database) return;
  try {
    database.close();
  } catch {
    /* ignore */
  }
  database = null;
}

function parseStringArray(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

function toSnapshotRow(row: SnapshotDbRow): SnapshotRow {
  return {
    id: Number(row.id),
    createdAt: row.created_at,
    windows: parseStringArray(row.windows).filter(
      (item): item is WindowKey => item === '7d' || item === '30d' || item === '90d',
    ),
    repoCount: Number(row.repo_count),
    source: row.source,
  };
}

function toRepoRecord(row: RepoDbRow): RepoRecord {
  return {
    window: row.window as WindowKey,
    fullName: row.full_name,
    stars: Number(row.stars),
    forks: Number(row.forks),
    language: row.language,
    description: row.description,
    url: row.url,
    topics: parseStringArray(row.topics),
    createdAt: row.created_at,
    heat: Number(row.heat),
    matchedTrends: parseStringArray(row.matched_trends),
  };
}

function toPushRow(row: PushDbRow): PushRow {
  return {
    id: Number(row.id),
    snapshotId: Number(row.snapshot_id),
    createdAt: row.created_at,
    status: row.status === 'success' ? 'success' : 'failed',
    format: row.format,
    error: row.error,
  };
}

/** 一个窗口内准备落库的仓库（已算好热度与命中方向）。 */
export interface SnapshotRepoInput extends RawRepo {
  window: WindowKey;
  heat: number;
  matchedTrends: string[];
}

export interface CreateSnapshotInput {
  windows: WindowKey[];
  source: string;
  repos: SnapshotRepoInput[];
  createdAt?: string;
}

/**
 * 写入一个快照及其全部仓库记录（单事务）。
 */
export function createSnapshot(input: CreateSnapshotInput): SnapshotRow {
  const db = getDb();
  const createdAt = input.createdAt ?? new Date().toISOString();

  const repoCount = new Set(input.repos.map((repo) => repo.fullName.toLowerCase())).size;
  db.exec('BEGIN');
  try {
    const snapshotStmt = db.prepare(
      'INSERT INTO snapshots (created_at, windows, repo_count, source) VALUES (?, ?, ?, ?)',
    );
    const snapshotResult = snapshotStmt.run(
      createdAt,
      JSON.stringify(input.windows),
      repoCount,
      input.source,
    );
    const snapshotId = Number(snapshotResult.lastInsertRowid);

    const repoStmt = db.prepare(
      `INSERT INTO repos
        (snapshot_id, full_name, stars, forks, language, description, url, topics, created_at, window, heat, matched_trends)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const repo of input.repos) {
      repoStmt.run(
        snapshotId,
        repo.fullName,
        repo.stars,
        repo.forks,
        repo.language,
        repo.description,
        repo.url,
        JSON.stringify(repo.topics),
        repo.createdAt,
        repo.window,
        repo.heat,
        JSON.stringify(repo.matchedTrends),
      );
    }

    db.exec('COMMIT');

    return {
      id: snapshotId,
      createdAt,
      windows: input.windows,
      repoCount,
      source: input.source,
    };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** 快照列表，按 createdAt 倒序，最多 50 条（契约 6.3）。 */
export function listSnapshots(limit = 50): SnapshotRow[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM snapshots ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(limit) as unknown as SnapshotDbRow[];
  return rows.map(toSnapshotRow);
}

export function getSnapshot(id: number): SnapshotRow | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM snapshots WHERE id = ?').get(id) as unknown as
    | SnapshotDbRow
    | undefined;
  return row ? toSnapshotRow(row) : null;
}

/** 最新快照，供仪表盘与推送默认取值。 */
export function getLatestSnapshot(): SnapshotRow | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM snapshots ORDER BY created_at DESC, id DESC LIMIT 1')
    .get() as unknown as SnapshotDbRow | undefined;
  return row ? toSnapshotRow(row) : null;
}

export function countSnapshots(): number {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) AS count FROM snapshots').get() as unknown as {
    count: number;
  };
  return Number(row.count);
}

export function countRepos(): number {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) AS count FROM repos').get() as unknown as {
    count: number;
  };
  return Number(row.count);
}

/** 某快照下的全部仓库记录（可按窗口过滤）。 */
export function listRepos(snapshotId: number, window?: WindowKey): RepoRecord[] {
  const db = getDb();
  const rows = window
    ? (db
        .prepare('SELECT * FROM repos WHERE snapshot_id = ? AND window = ? ORDER BY stars DESC')
        .all(snapshotId, window) as unknown as RepoDbRow[])
    : (db
        .prepare('SELECT * FROM repos WHERE snapshot_id = ? ORDER BY stars DESC')
        .all(snapshotId) as unknown as RepoDbRow[]);
  return rows.map(toRepoRecord);
}

export interface CreatePushInput {
  snapshotId: number;
  status: 'success' | 'failed';
  format: string;
  error: string | null;
  createdAt?: string;
}

/** 写入推送记录（成功/失败都记，契约 6.6）。 */
export function createPush(input: CreatePushInput): PushRow {
  const db = getDb();
  const createdAt = input.createdAt ?? new Date().toISOString();
  const result = db
    .prepare('INSERT INTO pushes (snapshot_id, created_at, status, format, error) VALUES (?, ?, ?, ?, ?)')
    .run(input.snapshotId, createdAt, input.status, input.format, input.error);
  return {
    id: Number(result.lastInsertRowid),
    snapshotId: input.snapshotId,
    createdAt,
    status: input.status,
    format: input.format,
    error: input.error,
  };
}

/** 推送历史，按 createdAt 倒序，最多 50 条（契约 6.7）。 */
export function listPushes(limit = 50): PushRow[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM pushes ORDER BY created_at DESC, id DESC LIMIT ?')
    .all(limit) as unknown as PushDbRow[];
  return rows.map(toPushRow);
}
