/**
 * 请求参数校验工具（契约第十一节：校验失败 → BAD_REQUEST）。
 */
import { AppError } from '../lib/errors.js';
import type { WindowKey } from '../types.js';
import { isWindowKey, WINDOW_KEYS } from '../types.js';

export type JsonBody = Record<string, unknown>;

export function asBody(value: unknown): JsonBody {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonBody) : {};
}

/** 解析 windows 数组，缺省返回三个窗口；非法值抛 BAD_REQUEST。 */
export function parseWindows(value: unknown): WindowKey[] {
  if (value === undefined || value === null) return [...WINDOW_KEYS];
  if (!Array.isArray(value)) {
    throw AppError.badRequest('windows 必须是字符串数组，例如 ["7d","30d"]');
  }
  if (value.length === 0) return [...WINDOW_KEYS];

  const windows: WindowKey[] = [];
  for (const item of value) {
    if (!isWindowKey(item)) {
      throw AppError.badRequest(`windows 含非法窗口 "${String(item)}"，仅支持 7d / 30d / 90d`);
    }
    if (!windows.includes(item)) windows.push(item);
  }
  return windows;
}

export function parseInteger(
  value: unknown,
  field: string,
  options: { min: number; max: number; fallback: number },
): number {
  if (value === undefined || value === null || value === '') return options.fallback;
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    throw AppError.badRequest(`${field} 必须是整数`);
  }
  if (parsed < options.min || parsed > options.max) {
    throw AppError.badRequest(`${field} 必须在 ${options.min} 到 ${options.max} 之间`);
  }
  return parsed;
}

/** 解析路径里的数字 id。 */
export function parseIdParam(value: string | undefined, field: string): number {
  const raw = (value ?? '').trim();
  const parsed = Number.parseInt(raw, 10);
  if (!/^\d+$/.test(raw) || !Number.isFinite(parsed) || parsed <= 0) {
    throw AppError.badRequest(`${field} 必须是正整数`);
  }
  return parsed;
}

export function parseOptionalString(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw AppError.badRequest(`${field} 必须是字符串`);
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** 校验 webhook 必须是 http(s) URL。 */
export function parseWebhookUrl(value: unknown): string | null {
  const raw = parseOptionalString(value, 'webhookUrl');
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw AppError.badRequest('webhookUrl 不是合法的 URL');
  }
  if (url.protocol !== 'https:' || !['open.feishu.cn', 'open.larksuite.com'].includes(url.hostname)
      || url.username || url.password || url.port || !/^\/open-apis\/bot\/v2\/hook\/[\w-]+$/.test(url.pathname)) {
    throw AppError.badRequest('请填写飞书或 Lark 自定义群机器人的 HTTPS Webhook 地址');
  }
  return raw;
}
