/**
 * POST /api/push/feishu（契约 6.6）与 GET /api/pushes（契约 6.7）。
 *
 * 支持两种推送方式：
 * 1. 群机器人 Webhook：webhookUrl 省略时读服务端 FEISHU_WEBHOOK
 * 2. 应用身份：提供 appId + appSecret（+ receiveId），可额外内嵌热力图图片
 *
 * 推送记录成功/失败都写入 pushes 表。
 */
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { buildSnapshotDetail } from '../lib/aggregate.js';
import { createPush, getLatestSnapshot, getSnapshot, listPushes, listRepos } from '../lib/db.js';
import { AppError } from '../lib/errors.js';
import {
  appendImageToCard,
  buildFeishuCard,
  buildFeishuPayload,
  buildPushResult,
  getTenantAccessToken,
  isPushFormat,
  isReceiveIdType,
  sendMessageAsApp,
  sendToFeishu,
  uploadImage,
  type PushFormat,
  type ReceiveIdType,
} from '../lib/feishu.js';
import { FEISHU_APP_ID, FEISHU_APP_SECRET, FEISHU_RECEIVE_ID, FEISHU_RECEIVE_ID_TYPE, FEISHU_WEBHOOK, REPO_ROOT } from '../lib/paths.js';
import type { SnapshotDetail } from '../types.js';
import { asyncHandler, sendOk } from './respond.js';
import { asBody, parseOptionalString, parseWebhookUrl } from './validate.js';

export const pushRouter = Router();
export const pushesRouter = Router();

function resolveSnapshotId(value: unknown): number {
  if (value === undefined || value === null || value === '') {
    const latest = getLatestSnapshot();
    if (!latest) throw AppError.notFound('暂无快照，请先调用 POST /api/ingest 抓取数据');
    return latest.id;
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed <= 0) {
    throw AppError.badRequest('snapshotId 必须是正整数');
  }
  return parsed;
}

function resolveFormat(value: unknown): PushFormat {
  if (value === undefined || value === null || value === '') return 'interactive';
  if (!isPushFormat(value)) {
    throw AppError.badRequest('format 仅支持 interactive 或 text');
  }
  return value;
}

function loadDetail(snapshotId: number): SnapshotDetail {
  const snapshot = getSnapshot(snapshotId);
  if (!snapshot) throw AppError.notFound(`快照 ${snapshotId} 不存在`);
  return buildSnapshotDetail(snapshot, listRepos(snapshot.id));
}

/** 读取本地热力图图片（由 npm run heatmap 生成）。 */
function readHeatmapImage(snapshotId: number): Buffer | null {
  const file = path.join(REPO_ROOT, 'output', `heatmap-${snapshotId}.png`);
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

pushRouter.post(
  '/feishu',
  asyncHandler(async (req, res) => {
    const body = asBody(req.body);
    const snapshotId = resolveSnapshotId(body.snapshotId);
    const format = resolveFormat(body.format);
    const withImage = body.withImage === true;

    const appId = parseOptionalString(body.appId, 'appId') ?? FEISHU_APP_ID;
    const appSecret = parseOptionalString(body.appSecret, 'appSecret') ?? FEISHU_APP_SECRET;
    const receiveId = parseOptionalString(body.receiveId, 'receiveId') ?? FEISHU_RECEIVE_ID;
    const receiveIdTypeRaw =
      parseOptionalString(body.receiveIdType, 'receiveIdType') ?? FEISHU_RECEIVE_ID_TYPE;

    const mode = body.mode ?? (body.webhookUrl ? 'webhook' : appId && appSecret ? 'app' : 'webhook');
    if (mode !== 'webhook' && mode !== 'app') throw AppError.badRequest('推送方式必须为 webhook 或 app');

    const detail = loadDetail(snapshotId);

    // ---- 方式一：应用身份（可内嵌热力图）----
    if (mode === 'app') {
      if (!appId || !appSecret) throw AppError.badRequest('请填写飞书应用 ID 和密钥');
      if (!receiveId) {
        throw new AppError(
          'BAD_REQUEST',
          '使用应用身份推送需要 receiveId（open_id / user_id / email / chat_id）。',
        );
      }
      if (receiveIdTypeRaw && !isReceiveIdType(receiveIdTypeRaw)) throw AppError.badRequest('接收者类型无效');
      let imageWarning: string | undefined;
      const receiveIdType: ReceiveIdType =
        receiveIdTypeRaw && isReceiveIdType(receiveIdTypeRaw) ? receiveIdTypeRaw : 'open_id';

      try {
        const token = await getTenantAccessToken({ appId, appSecret });

        let payload: ReturnType<typeof buildFeishuPayload>;
        if (format === 'interactive' && withImage) {
          const card = buildFeishuCard(detail);
          payload = card;
          const image = readHeatmapImage(snapshotId);
          if (image) {
            try {
              payload = appendImageToCard(card, await uploadImage(token, image));
            } catch {
              imageWarning = '图片上传失败，已发送文字卡片';
            }
          } else {
            imageWarning = '当前快照未导出热力图，已发送文字卡片';
          }
        } else {
          payload = buildFeishuPayload(detail, format);
        }

        await sendMessageAsApp(token, receiveId, receiveIdType, payload);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        createPush({ snapshotId, status: 'failed', format, error: message });
        throw error instanceof AppError ? error : new AppError('FEISHU_ERROR', message);
      }

      createPush({ snapshotId, status: 'success', format, error: null });
      sendOk(res, { ...buildPushResult(detail, format), via: 'app', warning: imageWarning });
      return;
    }

    // ---- 方式二：群机器人 Webhook ----
    const webhookUrl = parseWebhookUrl(body.webhookUrl ?? FEISHU_WEBHOOK);
    if (!webhookUrl) {
      throw new AppError(
        'NO_WEBHOOK',
        '未提供 webhookUrl，且服务端未配置 FEISHU_WEBHOOK。请在请求体中传入 webhookUrl，或在 .env 中设置 FEISHU_WEBHOOK。',
      );
    }

    const payload = buildFeishuPayload(detail, format);

    try {
      await sendToFeishu(webhookUrl, payload);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      createPush({ snapshotId, status: 'failed', format, error: message });
      throw error instanceof AppError ? error : new AppError('FEISHU_ERROR', message);
    }

    createPush({ snapshotId, status: 'success', format, error: null });
    sendOk(res, { ...buildPushResult(detail, format), via: 'webhook' });
  }),
);

pushesRouter.get(
  '/',
  asyncHandler((_req, res) => {
    sendOk(res, listPushes(50));
  }),
);
