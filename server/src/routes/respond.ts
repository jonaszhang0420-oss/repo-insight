/**
 * 统一响应包裹与错误处理（契约第六节）。
 *
 *   { "ok": true, "data": ... }
 *   { "ok": false, "error": { "code": "...", "message": "..." } }
 */
import type { NextFunction, Request, Response } from 'express';
import { AppError, type ErrorCode, statusForCode } from '../lib/errors.js';

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

export interface ApiFailure {
  ok: false;
  error: { code: ErrorCode; message: string };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export function sendOk<T>(res: Response, data: T, status = 200): void {
  const body: ApiSuccess<T> = { ok: true, data };
  res.status(status).json(body);
}

export function sendError(res: Response, code: ErrorCode, message: string): void {
  const body: ApiFailure = { ok: false, error: { code, message } };
  res.status(statusForCode(code)).json(body);
}

/** 包装 async handler，把 rejection 转交给错误中间件。 */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void> | void,
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    try {
      const result = handler(req, res, next);
      if (result instanceof Promise) result.catch(next);
    } catch (error) {
      next(error);
    }
  };
}

/** 兜底错误中间件：AppError 按其 code 输出，其余按 INTERNAL。 */
export function errorMiddleware(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) return;

  if (error instanceof AppError) {
    sendError(res, error.code, error.message);
    return;
  }

  const message = error instanceof Error ? error.message : String(error);
  console.error('[repo-insight] 未处理的服务端错误：', error);
  sendError(res, 'INTERNAL', message || '服务端内部错误');
}

/** 404 兜底（仅 /api 路径）。 */
export function notFoundMiddleware(_req: Request, res: Response): void {
  sendError(res, 'NOT_FOUND', '接口不存在');
}
