import { useCallback, useEffect, useMemo, useState, type JSX } from 'react';
import { useApp } from '../context/AppContext';
import { api, describeError, errorHint, type ApiErrorCode } from '../api';
import { EmptyBlock, ErrorBlock, LoadingBlock, Panel } from '../components/States';
import { IconRefresh, IconSend } from '../components/Icons';
import { Spinner } from '../components/Spinner';
import { useToast } from '../components/Toast';
import { formatDateTime, formatRelative, formatNumber } from '../lib/format';
import type { PushRecord } from '../types';

type StatusFilter = 'all' | 'success' | 'failed';

export function PushesPage(): JSX.Element {
  const { openPush, snapshots, pushSignal } = useApp();
  const toast = useToast();

  const [records, setRecords] = useState<PushRecord[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<ApiErrorCode | null>(null);
  const [tick, setTick] = useState(0);
  const [filter, setFilter] = useState<StatusFilter>('all');
  const [repushingId, setRepushingId] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let alive = true;
    setLoading(true);
    setError(null);
    setErrorCode(null);

    api
      .pushes(controller.signal)
      .then((data) => {
        if (!alive) return;
        // 契约 6.7 未规定顺序，按 createdAt 倒序展示更符合直觉。
        const sorted = [...data].sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        );
        setRecords(sorted);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (!alive || controller.signal.aborted) return;
        setError(describeError(cause));
        setErrorCode((cause as { code?: ApiErrorCode }).code ?? null);
        setLoading(false);
      });

    return () => {
      alive = false;
      controller.abort();
    };
  }, [tick, pushSignal]);

  const reload = useCallback((): void => setTick((value) => value + 1), []);

  /** 重新推送：直接复用服务端 .env 的 webhook（契约 6.6 webhookUrl 可省略）。 */
  const repush = useCallback(
    (record: PushRecord): void => {
      setRepushingId(record.id);
      api
        .pushFeishu({ snapshotId: record.snapshotId, format: record.format, mode: 'webhook' })
        .then((result) => {
          setRepushingId(null);
          toast.success(
            `已重新推送快照 #${result.snapshotId}（${result.trendCount} 个方向，${result.format === 'interactive' ? '富文本卡片' : '纯文本'}）`,
          );
          reload();
        })
        .catch((cause: unknown) => {
          const code = (cause as { code?: ApiErrorCode }).code ?? null;
          setRepushingId(null);
          toast.error(`重新推送失败：${describeError(cause)}`, { hint: errorHint(code) ?? undefined });
          reload();
        });
    },
    [reload, toast],
  );

  const visible = useMemo(() => {
    if (!records) return [];
    if (filter === 'all') return records;
    return records.filter((record) => record.status === filter);
  }, [filter, records]);

  const counts = useMemo(() => {
    const all = records ?? [];
    return {
      all: all.length,
      success: all.filter((record) => record.status === 'success').length,
      failed: all.filter((record) => record.status === 'failed').length,
    };
  }, [records]);

  return (
    <div className="page">
      <Panel
        title="推送历史"
        subtitle="服务端 pushes 表记录（成功与失败都会记录）"
        actions={
          <>
            <div className="segmented" role="group" aria-label="按状态筛选">
              {(
                [
                  ['all', `全部 ${counts.all}`],
                  ['success', `成功 ${counts.success}`],
                  ['failed', `失败 ${counts.failed}`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`segmented__btn${filter === key ? ' segmented__btn--active' : ''}`}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn--ghost btn--sm" onClick={reload} disabled={loading}>
              {loading ? <Spinner size={13} /> : <IconRefresh size={14} />}
              刷新
            </button>
          </>
        }
        bodyClassName="panel__body--flush"
      >
        {loading && !records ? (
          <LoadingBlock label="正在加载推送历史…" rows={4} />
        ) : error && !records ? (
          <ErrorBlock
            title="推送历史加载失败"
            message={error}
            hint={errorHint(errorCode)}
            onRetry={reload}
            retrying={loading}
          />
        ) : visible.length === 0 ? (
          <EmptyBlock
            title={filter === 'all' ? '还没有推送记录' : '该状态下没有记录'}
            message={
              filter === 'all'
                ? '在顶栏点击「推送飞书」即可把当前快照发送到飞书群。'
                : '切换筛选条件查看其它记录。'
            }
            action={
              snapshots.length > 0 && filter === 'all' ? (
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => openPush(snapshots[0].id)}
                >
                  <IconSend size={14} />
                  推送最新快照
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">记录</th>
                  <th scope="col">快照</th>
                  <th scope="col">时间</th>
                  <th scope="col">状态</th>
                  <th scope="col">格式</th>
                  <th scope="col">错误信息</th>
                  <th scope="col" className="data-table__actions-col">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((record) => {
                  const snapshot = snapshots.find((item) => item.id === record.snapshotId) ?? null;
                  return (
                    <tr key={record.id} className={record.status === 'failed' ? 'data-table__row--failed' : ''}>
                      <td className="data-table__mono">#{record.id}</td>
                      <td>
                        <span className="data-table__snapshot">#{record.snapshotId}</span>
                        {snapshot ? (
                          <span className="data-table__sub">{formatNumber(snapshot.repoCount)} 仓库</span>
                        ) : null}
                      </td>
                      <td>
                        <span title={record.createdAt}>{formatDateTime(record.createdAt)}</span>
                        <span className="data-table__sub">{formatRelative(record.createdAt)}</span>
                      </td>
                      <td>
                        <span className={`status status--${record.status}`}>
                          <span className="status__dot" aria-hidden />
                          {record.status === 'success' ? '成功' : '失败'}
                        </span>
                      </td>
                      <td>
                        <span className="pill pill--format">
                          {record.format === 'interactive' ? '富文本卡片' : '纯文本'}
                        </span>
                      </td>
                      <td className="data-table__error" title={record.error ?? ''}>
                        {record.error ?? '—'}
                      </td>
                      <td className="data-table__actions-col">
                        <button
                          type="button"
                          className="btn btn--ghost btn--xs"
                          onClick={() => repush(record)}
                          disabled={repushingId === record.id}
                          title={`使用服务端 webhook 重新推送快照 #${record.snapshotId}`}
                        >
                          {repushingId === record.id ? <Spinner size={12} /> : <IconRefresh size={13} />}
                          {repushingId === record.id ? '推送中' : '重新推送'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
