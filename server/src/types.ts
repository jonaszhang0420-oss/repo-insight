/**
 * 全局共享类型定义（前后端契约见 docs/API-CONTRACT.md）。
 */

/** 固定三个时间窗口，见契约第三节。 */
export type WindowKey = '7d' | '30d' | '90d';

export const WINDOW_KEYS: readonly WindowKey[] = ['7d', '30d', '90d'];

export function isWindowKey(value: unknown): value is WindowKey {
  return value === '7d' || value === '30d' || value === '90d';
}

/** 趋势方向定义（契约第四节），由 GET /api/trends/definitions 暴露给前端。 */
export interface TrendDefinition {
  id: string;
  name: string;
  color: string;
  keywords: string[];
}

/** 从 GitHub / 本地样本文件读到的原始仓库。 */
export interface RawRepo {
  fullName: string;
  stars: number;
  forks: number;
  language: string | null;
  description: string | null;
  url: string;
  topics: string[];
  createdAt: string | null;
}

/** 落库用的仓库记录：带上所属窗口、热度分与命中的方向 id。 */
export interface RepoRecord extends RawRepo {
  window: WindowKey;
  heat: number;
  matchedTrends: string[];
}

export interface SnapshotRow {
  id: number;
  createdAt: string;
  windows: WindowKey[];
  repoCount: number;
  source: string;
}

export interface PushRow {
  id: number;
  snapshotId: number;
  createdAt: string;
  status: 'success' | 'failed';
  format: string;
  error: string | null;
}

/** 仓库热度分拆解，见契约第五节。 */
export interface RepoScore {
  starsScore: number;
  growthScore: number;
  engagementScore: number;
  heat: number;
}

export interface TopRepo {
  fullName: string;
  stars: number;
  language: string | null;
  description: string | null;
  url: string;
  heat: number;
}

export interface TrendSummary {
  id: string;
  name: string;
  color: string;
  totalStars: number;
  repoCount: number;
  heat: number;
  byWindow: Record<WindowKey, number | null>;
  topRepos: TopRepo[];
}

export interface LanguageStat {
  language: string;
  count: number;
  stars: number;
}

export interface DashboardSummary {
  topTrendId: string | null;
  topTrendName: string | null;
  fastestGrowing: string | null;
  windowHighlights: Record<WindowKey, string | null>;
}

/** 某一天的新增仓库统计（用于「当天发布最多」）。 */
export interface DailyRelease {
  /** YYYY-MM-DD */
  date: string;
  /** 当天新建的仓库数（当前快照样本内） */
  count: number;
  /** 当天新建仓库的 stars 总和 */
  totalStars: number;
  /** 当天热度最高的仓库 */
  topRepo: TopRepo | null;
  /** 当天涉及最多的方向 id 列表（按仓库数倒序） */
  topTrends: Array<{ id: string; name: string; color: string; count: number }>;
}

/** 时间线：最近 N 天每天的新增仓库数。 */
export interface ReleaseTimeline {
  /** 统计覆盖的天数 */
  days: number;
  /** 按日期升序 */
  series: Array<{ date: string; count: number; totalStars: number }>;
  /** 峰值日期 */
  peak: { date: string; count: number } | null;
  /** 平均每天新增数 */
  average: number;
}

/** 「当天发布最多」聚合结果。 */
export interface ReleaseDigest {
  /** 指定日期（YYYY-MM-DD），默认今天 */
  date: string;
  /** 该日期的详细统计 */
  today: DailyRelease;
  /** 最近 N 天时间线 */
  timeline: ReleaseTimeline;
  /** 该日期新建的仓库列表（按热度倒序，最多 limit 条） */
  repos: TopRepo[];
  /** 样本内最新仓库的创建日期（GitHub 上刚建就上榜，通常就是今天或昨天） */
  latestDate: string | null;
}

/** GET /api/snapshots/:id 的 data 部分。 */
export interface SnapshotDetail {
  topRepos: Array<TopRepo & { trendName?: string; trendColor?: string }>;
  snapshot: SnapshotRow;
  trends: TrendSummary[];
  languages: LanguageStat[];
  summary: DashboardSummary;
  /** 当天发布统计（可选，旧快照可能没有） */
  releases?: ReleaseDigest;
}

/** POST /api/ingest 的返回体。 */
export interface IngestResult {
  snapshotId: number;
  windows: WindowKey[];
  repoCount: number;
  durationMs: number;
  warnings: string[];
}

/** POST /api/push/feishu 的返回体。 */
export interface PushResult {
  pushed: boolean;
  format: 'interactive' | 'text';
  snapshotId: number;
  trendCount: number;
}
