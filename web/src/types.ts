/**
 * 领域类型 —— 严格对齐 docs/API-CONTRACT.md（唯一事实来源）。
 *
 * 注意：方向（Trend）的 id / name / color / keywords 一律由
 * `GET /api/trends/definitions` 下发，前端不硬编码副本（见契约第四节末尾）。
 */

/** 时间窗口（契约第三节，固定三个）。 */
export type WindowKey = '7d' | '30d' | '90d';

export const WINDOW_KEYS: readonly WindowKey[] = ['7d', '30d', '90d'];

export const WINDOW_LABELS: Record<WindowKey, string> = {
  '7d': '7 天',
  '30d': '30 天',
  '90d': '90 天',
};

export const WINDOW_HINTS: Record<WindowKey, string> = {
  '7d': '最近 7 天新建的高星仓库（信号最快）',
  '30d': '最近 30 天',
  '90d': '最近 90 天（趋势更稳）',
};

/** 是否为合法窗口值。 */
export function isWindowKey(value: unknown): value is WindowKey {
  return value === '7d' || value === '30d' || value === '90d';
}

/** 把任意字符串数组过滤成合法窗口，并保持 7d/30d/90d 的固定顺序。 */
export function normalizeWindows(values: readonly string[] | null | undefined): WindowKey[] {
  if (!values) return [];
  return WINDOW_KEYS.filter((key) => values.includes(key));
}

/** 快照（契约 6.3 / 6.4）。 */
export interface Snapshot {
  id: number;
  createdAt: string;
  windows: WindowKey[];
  repoCount: number;
  source: string;
}

/** 仓库条目（契约 6.4 topRepos）。 */
export interface RepoEntry {
  fullName: string;
  stars: number;
  language: string | null;
  description: string | null;
  url: string;
  heat: number;
}

/** 方向聚合（契约 6.4 trends）。 */
export interface Trend {
  id: string;
  name: string;
  color: string;
  totalStars: number;
  repoCount: number;
  heat: number;
  byWindow: Record<WindowKey, number | null>;
  topRepos: RepoEntry[];
}

/** 语言分布（契约 6.4 languages）。 */
export interface LanguageStat {
  language: string;
  count: number;
  stars: number;
}

/** 仪表盘摘要（契约 6.4 summary）。 */
export interface SnapshotSummary {
  topTrendId: string | null;
  topTrendName: string | null;
  /** 增长最快的方向 id。 */
  fastestGrowing: string | null;
  windowHighlights: Record<WindowKey, string | null>;
}

/** 某一天的新增仓库统计。 */
export interface DailyRelease {
  date: string;
  count: number;
  totalStars: number;
  topRepo: RepoEntry | null;
  topTrends: Array<{ id: string; name: string; color: string; count: number }>;
}

/** 时间线。 */
export interface ReleaseTimeline {
  days: number;
  series: Array<{ date: string; count: number; totalStars: number }>;
  peak: { date: string; count: number } | null;
  average: number;
}

/** 当天发布聚合结果。 */
export interface ReleaseDigest {
  date: string;
  today: DailyRelease;
  timeline: ReleaseTimeline;
  repos: RepoEntry[];
  latestDate: string | null;
}

/** `GET /api/snapshots/:id` 的 data。 */
export interface SnapshotDetail {
  topRepos: Array<RepoEntry & { trendName?: string; trendColor?: string }>;
  snapshot: Snapshot;
  trends: Trend[];
  languages: LanguageStat[];
  summary: SnapshotSummary;
  /** 当天发布统计（可选）。 */
  releases?: ReleaseDigest;
}

/** 方向定义（契约 6.5）。 */
export interface TrendDefinition {
  id: string;
  name: string;
  color: string;
  keywords: string[];
}

/** 健康检查（契约 6.1）。 */
export interface HealthInfo {
  status: string;
  version: string;
  hasToken: boolean;
  dbRepos: number;
}

/** 抓取结果（契约 6.2）。 */
export interface IngestResult {
  snapshotId: number;
  windows: WindowKey[];
  repoCount: number;
  durationMs: number;
  warnings: string[];
}

/** 抓取请求体（契约 6.2，字段全部可选）。 */
export interface IngestRequest {
  windows?: WindowKey[];
  perPage?: number;
  minStars?: number;
}

/** 飞书推送格式（契约 6.6）。 */
export type PushFormat = 'interactive' | 'text';

/** 推送结果（契约 6.6）。 */
export interface PushResult {
  pushed: boolean;
  format: PushFormat;
  snapshotId: number;
  trendCount: number;
  /** 实际使用的推送通道：群机器人 webhook 或应用身份。 */
  via?: 'webhook' | 'app';
  warning?: string;
}

/** 推送历史记录（契约 6.7）。 */
export interface PushRecord {
  id: number;
  snapshotId: number;
  createdAt: string;
  status: 'success' | 'failed';
  format: PushFormat;
  error: string | null;
}

/**
 * 方向在某一窗口下的附加信息。
 *
 * 契约的 `byWindow` 只给出归一化热度，而热力图 tooltip 需要「该窗口内仓库数」。
 * 服务端若额外下发 `byWindowRepoCount` / `byWindowStats` 则直接使用；
 * 未下发时前端按「快照级仓库分布」估算，并标注为估算值（见 lib/heat.ts）。
 */
export interface WindowStat {
  heat: number | null;
  repoCount: number;
}

/** 宽松的运行时形状：用于容错解析服务端可能下发的扩展字段。 */
export type UnknownRecord = Record<string, unknown>;

