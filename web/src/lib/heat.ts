/**
 * 热力图的取值与配色计算。
 *
 * 契约（第十节）：单元格背景色 = 该方向主色 + 热度值决定透明度。
 * 这里把「热度 0~100」映射为 alpha 区间，保证：
 *  - 低热度仍可辨（不透明度过低导致看不见）
 *  - 高热度不刺眼（不透明度上限留白，配合深色主题）
 */
import { withAlpha } from './color';

const MIN_ALPHA = 0.1;
const MAX_ALPHA = 0.9;

/** 热度分（0~100）→ 背景透明度。非数值返回 0（由调用方置灰）。 */
export function heatAlpha(heat: number | null | undefined): number {
  if (heat === null || heat === undefined || !Number.isFinite(heat)) return 0;
  const clamped = Math.min(100, Math.max(0, heat));
  // 轻微幂函数：中低热度不至于糊成一片，高热度区间更有区分度。
  const eased = Math.pow(clamped / 100, 0.85);
  return MIN_ALPHA + eased * (MAX_ALPHA - MIN_ALPHA);
}

/** 单元格背景色（方向主色 + 热度透明度）。无数据返回中性底色。 */
export function heatCellBackground(color: string, heat: number | null | undefined): string {
  if (heat === null || heat === undefined || !Number.isFinite(heat)) {
    return 'var(--cell-empty-bg)';
  }
  const percent = Math.round(heatAlpha(heat) * 100);
  return withAlpha(color, heatAlpha(heat), percent);
}

/** 单元格文字色：热度越高越亮，保证在彩色底上可读。 */
export function heatCellTextColor(heat: number | null | undefined): string {
  if (heat === null || heat === undefined || !Number.isFinite(heat)) {
    return 'var(--text-faint)';
  }
  return heat >= 55 ? 'var(--text-strong)' : 'var(--text-primary)';
}

/**
 * 取方向在指定窗口的热度；服务端 `byWindow` 可能为 null（契约 6.4）。
 */
export function windowHeat(
  byWindow: Record<string, number | null | undefined>,
  window: string,
): number | null {
  const value = byWindow[window];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** 带方向主色的淡背景（用于 chip / 徽标）。 */
export function softTint(color: string, percent = 16): string {
  return withAlpha(color, percent / 100, percent);
}

/** 带方向主色的描边。 */
export function softBorder(color: string, percent = 30): string {
  return withAlpha(color, percent / 100, percent);
}

/** 热力色阶图例刻度（用于图例条）。 */
export const HEAT_LEGEND_STOPS: readonly number[] = [0, 25, 50, 75, 100];
