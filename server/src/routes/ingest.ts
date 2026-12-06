/**
 * POST /api/ingest（契约 6.2）—— 触发 GitHub 抓取。
 */
import { Router } from 'express';
import { ingestFromGithub } from '../services/ingest.js';
import { asBody, parseInteger, parseWindows } from './validate.js';
import { asyncHandler, sendOk } from './respond.js';

export const ingestRouter = Router();

ingestRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = asBody(req.body);
    const windows = parseWindows(body.windows);
    const perPage = parseInteger(body.perPage, 'perPage', { min: 1, max: 100, fallback: 100 });
    const minStars = parseInteger(body.minStars, 'minStars', { min: 0, max: 1_000_000, fallback: 50 });

    const result = await ingestFromGithub({ windows, perPage, minStars });
    sendOk(res, result, 201);
  }),
);
