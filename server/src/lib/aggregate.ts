/**
 * 趋势聚合（契约 6.4）。不落表，每次请求实时从 repos 计算。
 */
import type {
  DashboardSummary,
  LanguageStat,
  RepoRecord,
  SnapshotRow,
  SnapshotDetail,
  TopRepo,
  TrendDefinition,
  TrendSummary,
  WindowKey,
} from '../types.js';
import { WINDOW_KEYS } from '../types.js';
import { getTrendDefinition, TREND_DEFINITIONS } from './classifier.js';
import { buildReleaseDigest, reportDate } from './releases.js';
import { normalizeHeatMap, round1 } from './scoring.js';

const TOP_REPOS_PER_TREND = 5;
const MAX_LANGUAGES = 12;

function uniqueRepos(repos: RepoRecord[]): RepoRecord[] {
  const byName = new Map<string, RepoRecord>();
  for (const repo of repos) {
    const name = repo.fullName.toLowerCase();
    const previous = byName.get(name);
    if (!previous || repo.stars > previous.stars || (repo.stars === previous.stars && repo.heat > previous.heat)) {
      byName.set(name, repo);
    }
  }
  return [...byName.values()];
}

function groupByTrend(repos: RepoRecord[]): Map<string, RepoRecord[]> {
  const groups = new Map<string, RepoRecord[]>();
  for (const repo of repos) {
    for (const id of new Set(repo.matchedTrends)) {
      const group = groups.get(id);
      if (group) group.push(repo);
      else groups.set(id, [repo]);
    }
  }
  return groups;
}

function trendHeat(groups: Map<string, RepoRecord[]>): Map<string, number> {
  const sums = new Map<string, number>();
  for (const [id, group] of groups) sums.set(id, group.reduce((sum, repo) => sum + repo.heat, 0));
  return normalizeHeatMap(sums);
}

function compareHeat(a: RepoRecord, b: RepoRecord): number {
  return b.heat - a.heat || b.stars - a.stars || a.fullName.localeCompare(b.fullName);
}

function toTopRepo(repo: RepoRecord): TopRepo {
  const { fullName, stars, language, description, url, heat } = repo;
  return { fullName, stars, language, description, url, heat: round1(heat) };
}

export function buildSnapshotDetail(snapshot: SnapshotRow, repos: RepoRecord[]): SnapshotDetail {
  const windows = snapshot.windows;
  const records = repos.filter((repo) => windows.includes(repo.window));
  const unique = uniqueRepos(records);
  const groups = groupByTrend(unique);
  const overallHeat = trendHeat(groups);
  const perWindow = new Map(windows.map((window) => {
    const members = uniqueRepos(records.filter((repo) => repo.window === window));
    return [window, trendHeat(groupByTrend(members))] as const;
  }));

  const trends: TrendSummary[] = [];
  for (const definition of TREND_DEFINITIONS) {
    const members = groups.get(definition.id);
    if (!members) continue;
    const byWindow = {} as TrendSummary['byWindow'];
    for (const window of WINDOW_KEYS) byWindow[window] = perWindow.get(window)?.get(definition.id) ?? null;
    const topRepos = members.sort(compareHeat)
      .slice(0, TOP_REPOS_PER_TREND).map(toTopRepo);
    trends.push({
      id: definition.id, name: definition.name, color: definition.color,
      totalStars: members.reduce((sum, repo) => sum + repo.stars, 0),
      repoCount: members.length, heat: overallHeat.get(definition.id) ?? 0,
      byWindow, topRepos,
    });
  }
  trends.sort((a, b) => b.heat - a.heat || b.totalStars - a.totalStars || a.name.localeCompare(b.name));
  return {
    topRepos: unique.sort(compareHeat).slice(0, 12).map((repo) => {
      const primary = trends.find((trend) => repo.matchedTrends.includes(trend.id));
      return { ...toTopRepo(repo), trendName: primary?.name, trendColor: primary?.color };
    }),
    snapshot, trends, languages: buildLanguages(unique), summary: buildSummary(trends, windows),
    releases: buildReleaseDigest(unique, TREND_DEFINITIONS, reportDate(snapshot.createdAt)),
  };
}

function buildLanguages(repos: RepoRecord[]): LanguageStat[] {
  const groups = new Map<string, LanguageStat>();
  for (const repo of repos) {
    const language = repo.language?.trim();
    if (!language) continue;
    const entry = groups.get(language) ?? { language, count: 0, stars: 0 };
    entry.count += 1;
    entry.stars += repo.stars;
    groups.set(language, entry);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || b.stars - a.stars).slice(0, MAX_LANGUAGES);
}

/**
 * 顶部摘要：
 *  - topTrendId/topTrendName：总热度最高的方向
 *  - fastestGrowing：成长得分均值最高的方向（用仓库 heat 与 stars 的相对关系近似日均涨星最强的方向）
 *  - windowHighlights：每个窗口内热度最高的方向
 */
function buildSummary(trends: TrendSummary[], windows: WindowKey[]): DashboardSummary {
  const top = trends[0];

  const windowHighlights = {} as Record<WindowKey, string | null>;
  for (const window of WINDOW_KEYS) {
    let bestId: string | null = null;
    let bestHeat = -1;
    if (windows.includes(window)) {
      for (const trend of trends) {
        const heat = trend.byWindow[window];
        if (heat === null || heat === undefined) continue;
        if (heat > bestHeat) {
          bestHeat = heat;
          bestId = trend.id;
        }
      }
    }
    windowHighlights[window] = bestId;
  }

  return {
    topTrendId: top ? top.id : null,
    topTrendName: top ? top.name : null,
    fastestGrowing: pickFastestGrowing(trends),
    windowHighlights,
  };
}

/**
 * 「最快增长」= 短窗口热度相对长窗口的抬升幅度最大者。
 * 即 7d 热度相对 90d 的比值最高（7d 缺失时退回 30d vs 90d），体现最近火得最快。
 */
function pickFastestGrowing(trends: TrendSummary[]): string | null {
  const pairs: Array<[WindowKey, WindowKey]> = [
    ['7d', '90d'],
    ['30d', '90d'],
    ['7d', '30d'],
  ];

  for (const [fast, slow] of pairs) {
    let bestId: string | null = null;
    let bestRatio = 1;
    for (const trend of trends) {
      const fastHeat = trend.byWindow[fast];
      const slowHeat = trend.byWindow[slow];
      if (fastHeat === null || fastHeat === undefined) continue;
      if (slowHeat === null || slowHeat === undefined || slowHeat <= 0) continue;
      const ratio = fastHeat / slowHeat;
      if (ratio > bestRatio) {
        bestRatio = ratio;
        bestId = trend.id;
      }
    }
    if (bestId) return bestId;
  }

  return null;
}

export function definitionsForApi(): TrendDefinition[] {
  return TREND_DEFINITIONS.map((definition) => ({
    id: definition.id,
    name: definition.name,
    color: definition.color,
    keywords: [...definition.keywords],
  }));
}

export { getTrendDefinition };
