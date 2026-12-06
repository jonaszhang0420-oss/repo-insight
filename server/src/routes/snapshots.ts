/**
 * GET /api/snapshots（契约 6.3）与 GET /api/snapshots/:id（契约 6.4）。
 *
 * 附加：GET /api/snapshots/:id/releases —— 当天发布统计（可按日期查询）。
 */
import { Router } from 'express';
import { getSnapshot, listRepos, listSnapshots } from '../lib/db.js';
import { buildSnapshotDetail } from '../lib/aggregate.js';
import { AppError } from '../lib/errors.js';
import { buildReleaseDigest, isReportDate, reportDate } from '../lib/releases.js';
import { TREND_DEFINITIONS } from '../lib/classifier.js';
import { asyncHandler, sendOk } from './respond.js';
import { parseIdParam, parseInteger } from './validate.js';

export const snapshotsRouter = Router();

snapshotsRouter.get(
  '/',
  asyncHandler((_req, res) => {
    sendOk(res, listSnapshots(50));
  }),
);

/**
 * 当天发布统计。
 * query: date=YYYY-MM-DD（可选，默认快照创建日，北京时间）
 *        days=14（时间线天数）
 */
snapshotsRouter.get(
  '/:id/releases',
  asyncHandler((req, res) => {
    const id = parseIdParam(req.params.id, 'id');
    const snapshot = getSnapshot(id);
    if (!snapshot) {
      throw AppError.notFound(`快照 ${id} 不存在`);
    }

    const date = req.query.date ?? reportDate(snapshot.createdAt);
    if (typeof date !== 'string' || !isReportDate(date)) {
      throw AppError.badRequest('date 必须是有效的 YYYY-MM-DD 日期');
    }
    const days = parseInteger(req.query.days, 'days', { min: 1, max: 90, fallback: 14 });

    const repos = listRepos(snapshot.id);
    sendOk(res, buildReleaseDigest(repos, TREND_DEFINITIONS, date, days));
  }),
);

snapshotsRouter.get(
  '/:id',
  asyncHandler((req, res) => {
    const id = parseIdParam(req.params.id, 'id');
    const snapshot = getSnapshot(id);
    if (!snapshot) {
      throw AppError.notFound(`快照 ${id} 不存在`);
    }
    const repos = listRepos(snapshot.id);
    sendOk(res, buildSnapshotDetail(snapshot, repos));
  }),
);
