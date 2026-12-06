/**
 * 热度评分与归一化（契约第五节）。
 *
 *   stars 得分 = log10(stars + 1) * 10
 *   成长得分   = log10(stars / max(ageDays, 1) + 1) * 15      # 日均涨星
 *   互动得分   = log10(forks + 1) * 3
 *   仓库热度分 = stars 得分 + 成长得分 + 互动得分
 *   方向热度分 = Σ(该方向下仓库得分)，再归一化到 0~100
 *   归一化     = 方向热度分 / 该窗口内最高方向热度分 × 100，保留 1 位小数
 */
import type { RawRepo, RepoScore } from '../types.js';

const DAY_MS = 86_400_000;

/** 保留 1 位小数（四舍五入，避免浮点误差导致 89.99999 → 89.9）。 */
export function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

/**
 * 仓库存在天数。缺失 / 非法 created_at 时按 1 天处理（公式里的 max(ageDays, 1) 下界）。
 */
export function ageInDays(createdAt: string | null, now: Date): number {
  if (!createdAt) return 1;
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created)) return 1;
  return Math.max((now.getTime() - created) / DAY_MS, 1);
}

/**
 * 仓库热度分拆解。stars / forks 已在下层做了非负钳制，避免 log10 负数。
 */
export function scoreRepo(repo: RawRepo, now: Date): RepoScore {
  const stars = Math.max(repo.stars, 0);
  const forks = Math.max(repo.forks, 0);
  const ageDays = ageInDays(repo.createdAt, now);

  const starsScore = Math.log10(stars + 1) * 10;
  const growthScore = Math.log10(stars / Math.max(ageDays, 1) + 1) * 15;
  const engagementScore = Math.log10(forks + 1) * 3;

  return {
    starsScore,
    growthScore,
    engagementScore,
    heat: round1(starsScore + growthScore + engagementScore),
  };
}

/**
 * 方向热度分归一化：raw / maxRaw × 100，保留 1 位小数。
 * maxRaw <= 0 时全部返回 0。
 */
export function normalizeHeat(raw: number, maxRaw: number): number {
  if (!Number.isFinite(raw) || !Number.isFinite(maxRaw) || maxRaw <= 0) return 0;
  return round1((raw / maxRaw) * 100);
}

/**
 * 对一组「原始方向分」做归一化，返回 id → 0~100。
 */
export function normalizeHeatMap(rawByTrend: Map<string, number>): Map<string, number> {
  let maxRaw = 0;
  for (const raw of rawByTrend.values()) {
    if (raw > maxRaw) maxRaw = raw;
  }
  const normalized = new Map<string, number>();
  for (const [id, raw] of rawByTrend) {
    normalized.set(id, normalizeHeat(raw, maxRaw));
  }
  return normalized;
}

/** 万分位紧凑格式化，飞书卡片用（152340 → 15.2 万）。 */
export function formatCompactStars(stars: number): string {
  if (!Number.isFinite(stars) || stars <= 0) return '0';
  if (stars >= 10_000) {
    const wan = stars / 10_000;
    return `${wan >= 100 ? Math.round(wan) : round1(wan)} 万`;
  }
  return String(Math.round(stars));
}
