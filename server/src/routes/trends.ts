/**
 * GET /api/trends/definitions（契约 6.5）
 * 前端图例只从这里取名称与配色，不硬编码副本。
 */
import { Router } from 'express';
import { definitionsForApi } from '../lib/aggregate.js';
import { asyncHandler, sendOk } from './respond.js';

export const trendsRouter = Router();

trendsRouter.get(
  '/definitions',
  asyncHandler((_req, res) => {
    sendOk(res, definitionsForApi());
  }),
);
