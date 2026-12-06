/**
 * 颜色工具 —— 把方向主色与透明度组合成可用背景色。
 *
 * 优先输出 `rgba()`（任何浏览器都支持）；
 * 仅当颜色不是可解析的 hex / rgb 形式时，才退回 `color-mix()`。
 */

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function parseHex(input: string): Rgb | null {
  const hex = input.trim().replace(/^#/, '');
  if (hex.length === 3) {
    const r = Number.parseInt(hex[0] + hex[0], 16);
    const g = Number.parseInt(hex[1] + hex[1], 16);
    const b = Number.parseInt(hex[2] + hex[2], 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
  }
  if (hex.length === 6 || hex.length === 8) {
    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
  }
  return null;
}

function parseRgb(input: string): Rgb | null {
  const match = input.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  if (!match) return null;
  return {
    r: Number.parseInt(match[1], 10),
    g: Number.parseInt(match[2], 10),
    b: Number.parseInt(match[3], 10),
  };
}

/**
 * 给颜色叠加透明度，返回 CSS 背景值。
 * @param color 方向主色（如 `#6366f1`）
 * @param alpha 0~1
 * @param percentMix 无法解析时的 color-mix 百分比（0~100）
 */
export function withAlpha(color: string, alpha: number, percentMix?: number): string {
  const clamped = Math.min(1, Math.max(0, alpha));
  const rgb = parseHex(color) ?? parseRgb(color);
  if (rgb) {
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Number(clamped.toFixed(3))})`;
  }
  const percent = percentMix ?? Math.round(clamped * 100);
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`;
}

/** 判断颜色是否可解析为具体 RGB（用于决定是否需要 color-mix 兜底）。 */
export function isParseableColor(color: string): boolean {
  return parseHex(color) !== null || parseRgb(color) !== null;
}
