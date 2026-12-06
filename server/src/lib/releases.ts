/**
 * 「当天发布最多」聚合。
 *
 * 数据来源：repos.created_at 是 GitHub 仓库的创建时间。抓取用的是
 * `created:>YYYY-MM-DD stars:>N`，所以样本里全是近期新建的仓库。
 * 按创建日期分组，就能回答「今天 GitHub 上冒出来的新项目里，哪些方向最多」。
 *
 * 注意：这是**样本内**统计（每窗口最多 100 条），不是 GitHub 全量。
 * 但对「今天哪个方向在集中出新项目」这个判断足够——因为样本按 stars 取头部，
 * 反映的是「有热度的新项目」，比全量更有信号价值。
 */
import type {
  DailyRelease,
  ReleaseDigest,
  ReleaseTimeline,
  RepoRecord,
  TopRepo,
  TrendDefinition,
} from '../types.js';
import { getTrendDefinition } from './classifier.js';
import { round1 } from './scoring.js';

/** 时间线默认覆盖天数。 */
const DEFAULT_TIMELINE_DAYS = 14;
/** 单日仓库列表最多返回条数。 */
const MAX_DAY_REPOS = 30;
/** 单日涉及方向最多返回个数。 */
const MAX_DAY_TRENDS = 6;

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function reportDate(iso: string): string {
  return dayFormatter.format(new Date(iso));
}

export function isReportDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + 'T00:00:00Z');
  return Number.isFinite(day.getTime()) && day.toISOString().startsWith(value);
}

interface DayBucket {
  repos: RepoRecord[];
  seen: Set<string>;
}

/**
 * 按创建日期分桶。同一仓库在多个窗口出现时只计一次。
 */
function bucketByDate(repos: RepoRecord[]): Map<string, DayBucket> {
  const buckets = new Map<string, DayBucket>();
  for (const repo of repos) {
    if (!repo.createdAt || !Number.isFinite(Date.parse(repo.createdAt))) continue;
    const key = reportDate(repo.createdAt);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { repos: [], seen: new Set() };
      buckets.set(key, bucket);
    }
    if (bucket.seen.has(repo.fullName.toLowerCase())) continue;
    bucket.seen.add(repo.fullName.toLowerCase());
    bucket.repos.push(repo);
  }
  return buckets;
}

function toTopRepo(repo: RepoRecord): TopRepo {
  return {
    fullName: repo.fullName,
    stars: repo.stars,
    language: repo.language,
    description: repo.description,
    url: repo.url,
    heat: round1(repo.heat),
  };
}

/** 某一天的详细统计。 */
function buildDailyRelease(
  date: string,
  bucket: DayBucket | undefined,
  definitions: readonly TrendDefinition[],
): DailyRelease {
  if (!bucket || bucket.repos.length === 0) {
    return { date, count: 0, totalStars: 0, topRepo: null, topTrends: [] };
  }

  const sorted = [...bucket.repos].sort((a, b) => b.heat - a.heat || b.stars - a.stars);
  const totalStars = bucket.repos.reduce((sum, repo) => sum + repo.stars, 0);

  // 方向计数
  const trendCount = new Map<string, number>();
  for (const repo of bucket.repos) {
    for (const trendId of new Set(repo.matchedTrends)) {
      trendCount.set(trendId, (trendCount.get(trendId) ?? 0) + 1);
    }
  }

  const topTrends = [...trendCount.entries()]
    .map(([id, count]) => {
      const definition = definitions.find((d) => d.id === id) ?? getTrendDefinition(id);
      return {
        id,
        name: definition?.name ?? id,
        color: definition?.color ?? '#64748b',
        count,
      };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, MAX_DAY_TRENDS);

  return {
    date,
    count: bucket.repos.length,
    totalStars,
    topRepo: toTopRepo(sorted[0]!),
    topTrends,
  };
}

/** 最近 N 天的新增时间线。 */
function buildTimeline(buckets: Map<string, DayBucket>, days: number, endDate: string): ReleaseTimeline {
  const series: Array<{ date: string; count: number; totalStars: number }> = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(endDate + 'T00:00:00Z');
    day.setUTCDate(day.getUTCDate() - i);
    const date = day.toISOString().slice(0, 10);
    const bucket = buckets.get(date);
    series.push({
      date,
      count: bucket?.repos.length ?? 0,
      totalStars: bucket ? bucket.repos.reduce((sum, r) => sum + r.stars, 0) : 0,
    });
  }

  let peak: { date: string; count: number } | null = null;
  for (const point of series) {
    if (!peak || point.count > peak.count) peak = { date: point.date, count: point.count };
  }
  if (peak && peak.count === 0) peak = null;

  const total = series.reduce((sum, point) => sum + point.count, 0);
  const average = series.length > 0 ? round1(total / series.length) : 0;

  return { days, series, peak, average };
}

/**
 * 构建「当天发布」摘要。
 *
 * @param repos        快照内的全部仓库
 * @param definitions  方向定义
 * @param targetDate   目标日期（北京时间 YYYY-MM-DD）
 * @param days         时间线天数
 */
export function buildReleaseDigest(
  repos: RepoRecord[],
  definitions: readonly TrendDefinition[],
  targetDate: string,
  days = DEFAULT_TIMELINE_DAYS,
): ReleaseDigest {
  const buckets = bucketByDate(repos);

  const latestDate = [...buckets.keys()].sort().at(-1) ?? null;

  const targetBucket = buckets.get(targetDate);
  const today = buildDailyRelease(targetDate, targetBucket, definitions);

  const dayRepos = (targetBucket?.repos ?? [])
    .slice()
    .sort((a, b) => b.heat - a.heat || b.stars - a.stars)
    .slice(0, MAX_DAY_REPOS)
    .map(toTopRepo);

  return {
    date: targetDate,
    today,
    timeline: buildTimeline(buckets, days, targetDate),
    repos: dayRepos,
    latestDate,
  };
}
