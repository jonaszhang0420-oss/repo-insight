/**
 * Express 应用装配（不含 listen，便于测试与复用）。
 *
 * 路由全部挂在 /api 下，响应统一 {ok,data} / {ok,error} 包裹。
 * 生产模式下若 web/dist 存在则静态托管前端。
 */
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import { CORS_ORIGINS, WEB_DIST_DIR } from './lib/paths.js';
import { healthRouter } from './routes/health.js';
import { ingestRouter } from './routes/ingest.js';
import { oauthRouter } from './routes/oauth.js';
import { pushRouter, pushesRouter } from './routes/push.js';
import { errorMiddleware, notFoundMiddleware, sendOk } from './routes/respond.js';
import { snapshotsRouter } from './routes/snapshots.js';
import { trendsRouter } from './routes/trends.js';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');

  // 契约要求 CORS 允许 5173；同源请求（静态托管）不带 Origin，直接放行。
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || CORS_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );

  app.use('/api', (req, res, next) => {
    const host = (req.headers.host ?? '').split(':')[0];
    if (!['localhost', '127.0.0.1'].includes(host) && !req.headers.host?.startsWith('[::1]:')) {
      res.status(403).json({ ok: false, error: { code: 'BAD_REQUEST', message: '仅支持本机访问' } });
      return;
    }
    const origin = req.headers.origin;
    if (req.method === 'POST' && origin && origin !== 'http://' + req.headers.host && !CORS_ORIGINS.includes(origin)) {
      res.status(403).json({ ok: false, error: { code: 'BAD_REQUEST', message: '请求来源未获允许' } });
      return;
    }
    next();
  });
  app.use(express.json({ limit: '2mb' }));

  app.get('/api', (_req, res) => {
    sendOk(res, {
      name: 'repo-insight',
      endpoints: [
        'GET /api/health',
        'POST /api/ingest',
        'GET /api/snapshots',
        'GET /api/snapshots/:id',
        'GET /api/trends/definitions',
        'POST /api/push/feishu',
        'GET /api/pushes',
      ],
    });
  });

  app.use('/api/health', healthRouter);
  app.use('/api/ingest', ingestRouter);
  app.use('/api/snapshots', snapshotsRouter);
  app.use('/api/trends', trendsRouter);
  app.use('/api/push', pushRouter);
  app.use('/api/pushes', pushesRouter);
  app.use('/api/oauth', oauthRouter);

  // /api 下的未知路径 → NOT_FOUND（JSON）
  app.use('/api', notFoundMiddleware);

  // 生产模式：web/dist 存在则静态托管 + SPA fallback
  if (fs.existsSync(WEB_DIST_DIR)) {
    app.use(express.static(WEB_DIST_DIR));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(path.join(WEB_DIST_DIR, 'index.html'));
    });
  }

  app.use(errorMiddleware);

  return app;
}
