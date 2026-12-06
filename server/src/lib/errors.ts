/**
 * 统一错误对象（契约第十一节错误码表）。
 */
export type ErrorCode =
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'GITHUB_RATE_LIMIT'
  | 'GITHUB_UPSTREAM'
  | 'FEISHU_ERROR'
  | 'NO_WEBHOOK'
  | 'INTERNAL';

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  NOT_FOUND: 404,
  GITHUB_RATE_LIMIT: 429,
  GITHUB_UPSTREAM: 502,
  FEISHU_ERROR: 502,
  NO_WEBHOOK: 400,
  INTERNAL: 500,
};

export interface ErrorPayload {
  code: ErrorCode;
  message: string;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = STATUS_BY_CODE[code];
  }

  toPayload(): ErrorPayload {
    return { code: this.code, message: this.message };
  }

  static badRequest(message: string): AppError {
    return new AppError('BAD_REQUEST', message);
  }

  static notFound(message: string): AppError {
    return new AppError('NOT_FOUND', message);
  }

  static internal(message: string): AppError {
    return new AppError('INTERNAL', message);
  }
}

export function statusForCode(code: ErrorCode): number {
  return STATUS_BY_CODE[code];
}
