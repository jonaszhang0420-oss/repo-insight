/**
 * 类型化 API 客户端 —— 对齐 docs/API-CONTRACT.md 第六节。
 *
 * - base 走 `/api`（Vite 已把 /api 代理到 http://127.0.0.1:8787）
 * - 统一解析 `{ ok: true, data }` / `{ ok: false, error: { code, message } }`
 * - 失败一律抛 ApiError，携带 HTTP status 与契约第十一节的 code
 */
import type {
  HealthInfo,
  IngestRequest,
  IngestResult,
  PushFormat,
  PushRecord,
  PushResult,
  Snapshot,
  SnapshotDetail,
  TrendDefinition,
  UnknownRecord,
} from './types';

const API_BASE = '/api';

/** 契约第十一节的错误码。 */
export type ApiErrorCode =
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'GITHUB_RATE_LIMIT'
  | 'GITHUB_UPSTREAM'
  | 'FEISHU_ERROR'
  | 'NO_WEBHOOK'
  | 'INTERNAL'
  /** 网络层错误（连不上服务端 / 请求被中断），非契约错误码。 */
  | 'NETWORK_ERROR';

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;

  constructor(code: ApiErrorCode, message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

/** 把任意异常转成可读中文文案。 */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

/** 错误码 → 额外操作建议。 */
export function errorHint(code: ApiErrorCode | null): string | null {
  switch (code) {
    case 'GITHUB_RATE_LIMIT':
      return 'GitHub 接口已限流：请在服务端 .env 配置 GITHUB_TOKEN 后重试，或稍后再试。';
    case 'GITHUB_UPSTREAM':
      return 'GitHub 上游返回异常，稍后重试通常可恢复。';
    case 'FEISHU_ERROR':
      return '飞书返回了非 0 code：请检查机器人 webhook 是否有效、是否被移出群聊。';
    case 'NO_WEBHOOK':
      return '未提供 webhook 且服务端未配置 FEISHU_WEBHOOK，请在对话框里填写完整 webhook 地址。';
    case 'NETWORK_ERROR':
      return '无法连接 API 服务，请确认后端已启动，并检查 PORT 配置。';
    case 'NOT_FOUND':
      return '目标不存在：可能已被删除，请刷新快照列表。';
    default:
      return null;
  }
}

/** 兼容不同实现的错误体形状，尽量取出 code / message。 */
function readErrorBody(body: UnknownRecord, status: number): ApiError {
  const raw = body['error'];
  let code: string | undefined;
  let message: string | undefined;

  if (typeof raw === 'string') {
    message = raw;
  } else if (raw && typeof raw === 'object') {
    const record = raw as UnknownRecord;
    if (typeof record['code'] === 'string') code = record['code'];
    if (typeof record['message'] === 'string') message = record['message'];
  }
  if (!message && typeof body['message'] === 'string') message = body['message'];

  const known: readonly string[] = [
    'BAD_REQUEST',
    'NOT_FOUND',
    'GITHUB_RATE_LIMIT',
    'GITHUB_UPSTREAM',
    'FEISHU_ERROR',
    'NO_WEBHOOK',
    'INTERNAL',
  ];
  const normalized: ApiErrorCode = code && known.includes(code) ? (code as ApiErrorCode) : 'INTERNAL';

  return new ApiError(
    normalized,
    message ?? `请求失败（HTTP ${status}）`,
    status,
  );
}

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  /** 外部中断（AbortController）—— 用于组件卸载/取消。 */
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** 统一请求：解析包裹体、区分网络错误与业务错误。 */
async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, timeoutMs = 30_000 } = options;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = (): void => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: body === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
  } catch {
    const aborted = controller.signal.aborted && !signal?.aborted;
    throw new ApiError(
      'NETWORK_ERROR',
      aborted ? '请求超时，服务端未在预期时间内响应。' : '网络请求失败：无法连接 API 服务。',
      0,
    );
  } finally {
    window.clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onExternalAbort);
  }

  const text = await response.text();
  let parsed: UnknownRecord | null = null;
  if (text.length > 0) {
    try {
      const candidate: unknown = JSON.parse(text);
      if (candidate && typeof candidate === 'object') parsed = candidate as UnknownRecord;
    } catch {
      parsed = null;
    }
  }

  if (!parsed) {
    if (!response.ok) {
      throw new ApiError('INTERNAL', `服务端返回了非 JSON 响应（HTTP ${response.status}）`, response.status);
    }
    throw new ApiError('INTERNAL', '服务端返回了无法解析的响应体', response.status);
  }

  if (parsed['ok'] === true) {
    return parsed['data'] as T;
  }
  throw readErrorBody(parsed, response.status);
}

/* ------------------------------------------------------------------ */
/* 契约 6.1 ~ 6.7                                                      */
/* ------------------------------------------------------------------ */

export const api = {
  /** 6.1 健康检查。 */
  health(signal?: AbortSignal): Promise<HealthInfo> {
    return request<HealthInfo>('/health', { signal, timeoutMs: 10_000 });
  },

  /** 6.2 触发抓取。 */
  ingest(payload: IngestRequest = {}, signal?: AbortSignal): Promise<IngestResult> {
    return request<IngestResult>('/ingest', {
      method: 'POST',
      body: payload,
      signal,
      // 抓取三个窗口需要多次请求 GitHub，给足时间。
      timeoutMs: 180_000,
    });
  },

  /** 6.3 快照列表（按 createdAt 倒序，最多 50 条）。 */
  snapshots(signal?: AbortSignal): Promise<Snapshot[]> {
    return request<Snapshot[]>('/snapshots', { signal });
  },

  /** 6.4 快照详情（仪表盘主接口）。 */
  snapshotDetail(id: number, signal?: AbortSignal): Promise<SnapshotDetail> {
    return request<SnapshotDetail>(`/snapshots/${id}`, { signal });
  },

  /** 6.5 方向定义（id / name / color / keywords）。 */
  trendDefinitions(signal?: AbortSignal): Promise<TrendDefinition[]> {
    return request<TrendDefinition[]>('/trends/definitions', { signal });
  },

  /** 6.6 推送飞书；各字段省略时由服务端读取 .env。 */
  pushFeishu(
    payload: {
      snapshotId: number;
      mode?: 'app' | 'webhook';
      webhookUrl?: string;
      format?: PushFormat;
      appId?: string;
      appSecret?: string;
      receiveId?: string;
      receiveIdType?: string;
      withImage?: boolean;
    },
    signal?: AbortSignal,
  ): Promise<PushResult> {
    return request<PushResult>('/push/feishu', {
      method: 'POST',
      body: payload,
      signal,
      timeoutMs: 60_000,
    });
  },

  /** 6.7 推送历史。 */
  pushes(signal?: AbortSignal): Promise<PushRecord[]> {
    return request<PushRecord[]>('/pushes', { signal });
  },
};
