/**
 * GET /api/health（契约 6.1）
 */
import { Router } from 'express';
import { countRepos } from '../lib/db.js';
import { hasGithubToken } from '../lib/github.js';
import { APP_VERSION } from '../lib/paths.js';
import { asyncHandler, sendOk } from './respond.js';

export const healthRouter = Router();

healthRouter.get(
  '/',
  asyncHandler((_req, res) => {
    sendOk(res, {
      status: 'up',
      version: APP_VERSION,
      hasToken: hasGithubToken(),
      dbRepos: countRepos(),
    });
  }),
);
