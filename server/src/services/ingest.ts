/**
 * 抓取入库流水线：GitHub 抓取 → 分类 → 评分 → 落库。
 * 同时负责种子快照（契约第九节）。
 */
import { createSnapshot, countSnapshots, type SnapshotRepoInput } from '../lib/db.js';
import { classifyRepo } from '../lib/classifier.js';
import { fetchAllWindows, hasGithubToken, type FetchOptions } from '../lib/github.js';
import { scoreRepo } from '../lib/scoring.js';
import { SEED_DEMO } from '../lib/paths.js';
import { buildDemoWindows, loadRealGithubSamples, type LoadedWindow } from '../seed/demo-data.js';
import type { IngestResult, RawRepo, WindowKey } from '../types.js';

/** 对单个仓库做分类 + 评分，组装成落库记录。 */
export function toRepoInput(window: WindowKey, repo: RawRepo, now: Date): SnapshotRepoInput {
  return {
    ...repo,
    window,
    heat: scoreRepo(repo, now).heat,
    matchedTrends: classifyRepo(repo),
  };
}

/** 把「按窗口分组」的仓库展开成落库记录（同一窗口内 full_name 去重）。 */
export function flattenWindows(windows: LoadedWindow[], now: Date): SnapshotRepoInput[] {
  const out: SnapshotRepoInput[] = [];
  const seen = new Set<string>();

  for (const { window, repos } of windows) {
    for (const repo of repos) {
      const key = `${window}::${repo.fullName.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(toRepoInput(window, repo, now));
    }
  }

  return out;
}

/** 从 GitHub 实时抓取并落库。 */
export async function ingestFromGithub(options: FetchOptions): Promise<IngestResult> {
  const startedAt = Date.now();
  const result = await fetchAllWindows(options);

  const now = new Date();
  const windows = options.windows.filter((window) => Object.hasOwn(result.windowCounts, window));
  const loaded = windows.map((window) => ({
    window,
    repos: result.repos.filter((item) => item.window === window).map((item) => item.repo),
  }));

  const repos = flattenWindows(loaded, now);
  const snapshot = createSnapshot({
    windows,
    source: 'github',
    repos,
    createdAt: now.toISOString(),
  });

  return {
    snapshotId: snapshot.id,
    windows: snapshot.windows,
    repoCount: snapshot.repoCount,
    durationMs: Date.now() - startedAt,
    warnings: result.warnings,
  };
}

/**
 * 种子快照：优先用仓库根目录 data/gh-*.json 离线样本（source = 'sample'），
 * 失败或为空时退回内置演示数据（source = 'demo'）。
 */
export function seedSnapshot(): IngestResult | null {
  const startedAt = Date.now();
  const now = new Date();
  const warnings: string[] = [];

  let loaded = loadRealGithubSamples();
  warnings.push(...loaded.warnings);
  let source = 'sample';

  const realRepos = flattenWindows(loaded.windows, now);
  if (realRepos.length === 0) {
    warnings.push('真实样本不可用，已退回内置演示数据。');
    loaded = { windows: buildDemoWindows(now), warnings: [] };
    source = 'demo';
  }

  const repos = realRepos.length > 0 ? realRepos : flattenWindows(loaded.windows, now);
  if (repos.length === 0) return null;

  const snapshot = createSnapshot({
    windows: loaded.windows.map((item) => item.window),
    source,
    repos,
    createdAt: now.toISOString(),
  });

  return {
    snapshotId: snapshot.id,
    windows: snapshot.windows,
    repoCount: snapshot.repoCount,
    durationMs: Date.now() - startedAt,
    warnings,
  };
}

/**
 * 启动时调用：SEED_DEMO 开启且库中无快照时生成种子快照。
 */
export function seedIfEmpty(): IngestResult | null {
  if (!SEED_DEMO) return null;
  if (countSnapshots() > 0) return null;
  return seedSnapshot();
}

export { hasGithubToken };
