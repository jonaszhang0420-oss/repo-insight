/**
 * 飞书推送（契约第六节 6.6 与第七节）。
 *
 * - interactive：消息卡片，最多展示前 8 个方向，其余以「另有 N 个方向」结尾
 * - text：纯文本摘要
 * 飞书返回 {"code":0} 视为成功，非 0 时把 msg 透传到 error.message。
 */
import { AppError } from './errors.js';
import { formatCompactStars } from './scoring.js';
import type { PushResult, SnapshotDetail, TrendSummary } from '../types.js';

const FEISHU_TIMEOUT_MS = 15_000;
const MAX_CARD_TRENDS = 8;
const CIRCLED_NUMBERS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧'];

export type PushFormat = 'interactive' | 'text';

export function isPushFormat(value: unknown): value is PushFormat {
  return value === 'interactive' || value === 'text';
}

interface FeishuCardText {
  tag: 'lark_md' | 'plain_text';
  content: string;
}

interface FeishuCardElement {
  tag: string;
  text?: FeishuCardText;
  elements?: FeishuCardText[];
  img_key?: string;
  alt?: FeishuCardText;
}

export interface FeishuCard {
  msg_type: 'interactive';
  card: {
    config: { wide_screen_mode: boolean };
    header: { template: string; title: FeishuCardText };
    elements: FeishuCardElement[];
  };
}

/** 2026-12-04 21:20（服务器本地时区）。 */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function buildStatsContent(detail: SnapshotDetail): string {
  const windows = detail.snapshot.windows.join(' / ');
  return [
    `**统计窗口**：${windows}`,
    `**仓库样本**：${detail.snapshot.repoCount}`,
    `**生成时间**：${formatDateTime(detail.snapshot.createdAt)}`,
  ].join('\n');
}

function buildTrendContent(trend: TrendSummary, index: number): string {
  const badge = CIRCLED_NUMBERS[index] ?? `${index + 1}.`;
  const top = trend.topRepos[0];
  const lines = [
    `**${badge} ${trend.name}**  \`热度 ${trend.heat.toFixed(1)}\``,
    `${trend.repoCount} 个仓库 · ${formatCompactStars(trend.totalStars)} stars`,
  ];
  if (top) {
    lines.push(`[${top.fullName}](${top.url})${trend.topRepos.length > 1 ? ' 等' : ''}`);
  }
  return lines.join('\n');
}

/**
 * 组装飞书消息卡片（契约第七节结构）。
 */
export function buildFeishuCard(detail: SnapshotDetail): FeishuCard {
  const elements: FeishuCardElement[] = [
    { tag: 'div', text: { tag: 'lark_md', content: buildStatsContent(detail) } },
    { tag: 'hr' },
  ];

  const shown = detail.trends.slice(0, MAX_CARD_TRENDS);
  shown.forEach((trend, index) => {
    elements.push({ tag: 'div', text: { tag: 'lark_md', content: buildTrendContent(trend, index) } });
    elements.push({ tag: 'hr' });
  });

  const hidden = detail.trends.length - shown.length;
  if (hidden > 0) {
    elements.push({
      tag: 'div',
      text: { tag: 'lark_md', content: `另有 ${hidden} 个方向，详见 Repo Insight 仪表盘。` },
    });
    elements.push({ tag: 'hr' });
  }

  elements.push({
    tag: 'note',
    elements: [{ tag: 'plain_text', content: '由 Repo Insight 自动生成 · GitHub 公开数据' }],
  });

  return {
    msg_type: 'interactive',
    card: {
      config: { wide_screen_mode: true },
      header: {
        template: 'blue',
        title: { tag: 'plain_text', content: '🔥 Repo Insight · 技术趋势雷达' },
      },
      elements,
    },
  };
}

/**
 * 组装纯文本消息（msg_type = text）。
 */
export function buildFeishuText(detail: SnapshotDetail): { msg_type: 'text'; content: { text: string } } {
  const lines: string[] = [
    '🔥 Repo Insight · 技术趋势雷达',
    `统计窗口：${detail.snapshot.windows.join(' / ')}`,
    `仓库样本：${detail.snapshot.repoCount}`,
    `生成时间：${formatDateTime(detail.snapshot.createdAt)}`,
    '',
  ];

  const shown = detail.trends.slice(0, MAX_CARD_TRENDS);
  shown.forEach((trend, index) => {
    const badge = CIRCLED_NUMBERS[index] ?? `${index + 1}.`;
    const top = trend.topRepos[0];
    lines.push(`${badge} ${trend.name} | 热度 ${trend.heat.toFixed(1)} | ${trend.repoCount} 个仓库 | ${formatCompactStars(trend.totalStars)} stars`);
    if (top) lines.push(`   ${top.fullName} — ${top.url}`);
  });

  const hidden = detail.trends.length - shown.length;
  if (hidden > 0) lines.push('', `另有 ${hidden} 个方向，详见 Repo Insight 仪表盘。`);
  lines.push('', '由 Repo Insight 自动生成 · GitHub 公开数据');

  return { msg_type: 'text', content: { text: lines.join('\n') } };
}

export function buildFeishuPayload(detail: SnapshotDetail, format: PushFormat): ReturnType<typeof buildFeishuText> | FeishuCard {
  return format === 'text' ? buildFeishuText(detail) : buildFeishuCard(detail);
}

interface FeishuResponseBody {
  code?: unknown;
  msg?: unknown;
  StatusCode?: unknown;
  StatusMessage?: unknown;
}

/**
 * POST 到飞书 webhook。返回 {code:0} 视为成功，否则抛 FEISHU_ERROR。
 */
export async function sendToFeishu(webhookUrl: string, payload: unknown): Promise<void> {
  try {
    const response = await fetch(webhookUrl, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(FEISHU_TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.json() as FeishuResponseBody;
    const code = body?.code ?? body?.StatusCode;
    if (code !== 0 && code !== '0') throw new Error(String(body?.msg ?? body?.StatusMessage ?? '缺少成功回执'));
  } catch (error) {
    throw new AppError('FEISHU_ERROR', `飞书 Webhook 推送失败：${error instanceof Error ? error.message : error}`);
  }
}

/** 组装结果体（契约 6.6 响应）。 */
export function buildPushResult(detail: SnapshotDetail, format: PushFormat): PushResult {
  return {
    pushed: true,
    format,
    snapshotId: detail.snapshot.id,
    trendCount: detail.trends.length,
  };
}

/* ==========================================================================
 * 应用身份推送（比群机器人 Webhook 更强：可发图片、可指定接收人）
 * ========================================================================== */

const FEISHU_BASE = 'https://open.feishu.cn/open-apis';
const FEISHU_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

export interface AppCredentials {
  appId: string;
  appSecret: string;
}

export type ReceiveIdType = 'open_id' | 'user_id' | 'union_id' | 'email' | 'chat_id';

export function isReceiveIdType(value: unknown): value is ReceiveIdType {
  return (
    value === 'open_id' ||
    value === 'user_id' ||
    value === 'union_id' ||
    value === 'email' ||
    value === 'chat_id'
  );
}

interface FeishuApiResponse<T> {
  code?: number;
  msg?: string;
  data?: T;
}

/** 换取 tenant_access_token（有效期 2 小时）。 */
export async function getTenantAccessToken(creds: AppCredentials): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FEISHU_TIMEOUT_MS);
  try {
    const res = await fetch(`${FEISHU_BASE}/auth/v3/tenant_access_token/internal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ app_id: creds.appId, app_secret: creds.appSecret }),
      signal: controller.signal,
    });
    const body = (await res.json()) as { code?: number; msg?: string; tenant_access_token?: string };
    if (body.code !== 0 || !body.tenant_access_token) {
      throw new AppError('FEISHU_ERROR', `获取飞书 token 失败：${body.msg ?? `code ${body.code}`}`);
    }
    return body.tenant_access_token;
  } catch (error) {
    if (error instanceof AppError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new AppError('FEISHU_ERROR', `请求飞书 token 接口失败：${reason}`);
  } finally {
    clearTimeout(timeout);
  }
}

/** 上传图片到飞书，返回 image_key（用于卡片内嵌图）。 */
export async function uploadImage(
  token: string,
  imageBuffer: Buffer,
  filename = 'heatmap.png',
): Promise<string> {
  if (imageBuffer.byteLength > FEISHU_IMAGE_MAX_BYTES) {
    throw new AppError('FEISHU_ERROR', `图片超过飞书 10MB 上限：${imageBuffer.byteLength} 字节`);
  }
  const form = new FormData();
  form.append('image_type', 'message');
  form.append('image', new Blob([new Uint8Array(imageBuffer)], { type: 'image/png' }), filename);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`${FEISHU_BASE}/im/v1/images`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: controller.signal,
    });
    const body = (await res.json()) as FeishuApiResponse<{ image_key?: string }>;
    if (body.code !== 0 || !body.data?.image_key) {
      throw new AppError('FEISHU_ERROR', `上传图片失败：${body.msg ?? `code ${body.code}`}`);
    }
    return body.data.image_key;
  } catch (error) {
    if (error instanceof AppError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new AppError('FEISHU_ERROR', `上传图片请求失败：${reason}`);
  } finally {
    clearTimeout(timeout);
  }
}

/** 以应用身份发消息给指定接收者。 */
export async function sendMessageAsApp(
  token: string,
  receiveId: string,
  receiveIdType: ReceiveIdType,
  payload: ReturnType<typeof buildFeishuPayload>,
): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FEISHU_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${FEISHU_BASE}/im/v1/messages?receive_id_type=${encodeURIComponent(receiveIdType)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=utf-8',
        },
        body: JSON.stringify({
          receive_id: receiveId,
          msg_type: payload.msg_type,
          content: JSON.stringify(payload.msg_type === 'interactive' ? payload.card : payload.content),
        }),
        signal: controller.signal,
      },
    );
    const body = (await res.json()) as FeishuApiResponse<{ message_id?: string }>;
    if (!res.ok || body.code !== 0 || !body.data?.message_id) {
      throw new AppError('FEISHU_ERROR', `发送消息失败：${body.msg ?? `code ${body.code}`}`);
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new AppError('FEISHU_ERROR', `发送消息请求失败：${reason}`);
  } finally {
    clearTimeout(timeout);
  }
}

/** 在卡片末尾追加一张图片元素。 */
export function appendImageToCard(card: FeishuCard, imageKey: string): FeishuCard {
  const elements = card.card.elements.filter((el) => el.tag !== 'note');
  const note = card.card.elements.find((el) => el.tag === 'note');
  const withImage: FeishuCardElement[] = [
    ...elements,
    { tag: 'img', img_key: imageKey, alt: { tag: 'plain_text', content: '趋势热力图' } } as FeishuCardElement,
    { tag: 'hr' } as FeishuCardElement,
  ];
  if (note) withImage.push(note);
  return { ...card, card: { ...card.card, elements: withImage } };
}
