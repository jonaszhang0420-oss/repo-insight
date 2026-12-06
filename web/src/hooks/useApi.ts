import { useCallback, useEffect, useRef, useState } from 'react';
import { api, describeError, errorHint, type ApiErrorCode } from '../api';
import type { Snapshot, SnapshotDetail, TrendDefinition } from '../types';

/** 统一的异步资源状态。 */
export interface AsyncResource<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  errorCode: ApiErrorCode | null;
  hint: string | null;
  /** 重新拉取。 */
  reload: () => void;
}

function useAsyncResource<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
  enabled = true,
): AsyncResource<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(enabled);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<ApiErrorCode | null>(null);
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    if (!enabled) {
      setData(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let alive = true;
    setData(null);
    setLoading(true);
    setError(null);
    setErrorCode(null);

    loaderRef.current(controller.signal)
      .then((result) => {
        if (!alive) return;
        setData(result);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (!alive || controller.signal.aborted) return;
        const code = (cause as { code?: ApiErrorCode }).code ?? null;
        setError(describeError(cause));
        setErrorCode(code);
        setLoading(false);
      });

    return () => {
      alive = false;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, enabled]);

  const reload = useCallback((): void => setTick((value) => value + 1), []);

  return { data, loading, error, errorCode, hint: errorHint(errorCode), reload };
}

/** 快照列表。 */
export function useSnapshots(): AsyncResource<Snapshot[]> {
  return useAsyncResource<Snapshot[]>((signal) => api.snapshots(signal), []);
}

/** 快照详情（仪表盘主数据）。 */
export function useSnapshotDetail(id: number | null): AsyncResource<SnapshotDetail> {
  return useAsyncResource<SnapshotDetail>(
    (signal) => {
      if (id === null) return Promise.reject(new Error('未选择快照'));
      return api.snapshotDetail(id, signal);
    },
    [id],
    id !== null,
  );
}

/** 方向定义（名称 / 配色 / 关键词）。 */
export function useTrendDefinitions(): AsyncResource<TrendDefinition[]> {
  return useAsyncResource<TrendDefinition[]>((signal) => api.trendDefinitions(signal), []);
}
