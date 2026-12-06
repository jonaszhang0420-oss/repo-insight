import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, describeError, errorHint, type ApiErrorCode } from '../api';
import { useSnapshotDetail, useSnapshots, type AsyncResource } from '../hooks/useApi';
import { snapshotLabel } from '../lib/format';
import type { IngestResult, Snapshot, SnapshotDetail } from '../types';
import { useToast } from '../components/Toast';
import { PushDialog, type PushDialogValues } from '../components/PushDialog';

interface IngestState {
  running: boolean;
  /** 开始时间（用于进度文案）。 */
  startedAt: number | null;
  result: IngestResult | null;
  error: string | null;
  errorCode: ApiErrorCode | null;
}

interface AppContextValue {
  snapshots: Snapshot[];
  snapshotsResource: AsyncResource<Snapshot[]>;
  selectedId: number | null;
  selectSnapshot: (id: number) => void;
  detail: AsyncResource<SnapshotDetail>;
  /** 抓取状态与动作（契约 6.2）。 */
  ingest: IngestState;
  runIngest: () => void;
  /** 推送对话框（契约 6.6）。 */
  openPush: (snapshotId: number) => void;
  /** 最近一次成功推送，供 /pushes 页刷新。 */
  pushSignal: number;
}

const AppContext = createContext<AppContextValue | null>(null);

const SNAPSHOT_PARAM = 's';

export function AppProvider({ children }: { children: ReactNode }): JSX.Element {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const snapshotsResource = useSnapshots();
  const snapshots = useMemo(() => snapshotsResource.data ?? [], [snapshotsResource.data]);

  const requestedId = useMemo<number | null>(() => {
    const raw = searchParams.get(SNAPSHOT_PARAM);
    if (!raw) return null;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }, [searchParams]);

  const selectedId = requestedId ?? snapshots[0]?.id ?? null;

  const selectSnapshot = useCallback(
    (id: number): void => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(SNAPSHOT_PARAM, String(id));
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const detail = useSnapshotDetail(selectedId);

  const [ingest, setIngest] = useState<IngestState>({
    running: false,
    startedAt: null,
    result: null,
    error: null,
    errorCode: null,
  });

  const runIngest = useCallback((): void => {
    setIngest({ running: true, startedAt: Date.now(), result: null, error: null, errorCode: null });
    api
      .ingest()
      .then((result) => {
        setIngest({ running: false, startedAt: null, result, error: null, errorCode: null });
        const warningSuffix =
          result.warnings.length > 0 ? `（${result.warnings.length} 条警告）` : '';
        toast.success(
          `抓取完成：快照 #${result.snapshotId}，${result.repoCount} 个仓库${warningSuffix}`,
          { hint: result.warnings[0] },
        );
        selectSnapshot(result.snapshotId);
        snapshotsResource.reload();
      })
      .catch((cause: unknown) => {
        const code = (cause as { code?: ApiErrorCode }).code ?? null;
        const message = describeError(cause);
        setIngest({ running: false, startedAt: null, result: null, error: message, errorCode: code });
        toast.error(`抓取失败：${message}`, { hint: errorHint(code) ?? undefined });
      });
  }, [selectSnapshot, snapshotsResource, toast]);

  /* ---------------- 推送飞书 ---------------- */

  const [pushTarget, setPushTarget] = useState<number | null>(null);
  const [pushSubmitting, setPushSubmitting] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushErrorCode, setPushErrorCode] = useState<ApiErrorCode | null>(null);
  const [pushSignal, setPushSignal] = useState(0);

  const openPush = useCallback((snapshotId: number): void => {
    setPushTarget(snapshotId);
    setPushError(null);
    setPushErrorCode(null);
  }, []);

  const closePush = useCallback((): void => {
    if (pushSubmitting) return;
    setPushTarget(null);
  }, [pushSubmitting]);

  const submitPush = useCallback(
    (values: PushDialogValues): void => {
      if (pushTarget === null) return;
      setPushSubmitting(true);
      setPushError(null);
      setPushErrorCode(null);
      api
        .pushFeishu({
          snapshotId: pushTarget,
          mode: values.mode,
          webhookUrl: values.webhookUrl.length > 0 ? values.webhookUrl : undefined,
          format: values.format,
          appId: values.appId.length > 0 ? values.appId : undefined,
          appSecret: values.appSecret.length > 0 ? values.appSecret : undefined,
          receiveId: values.receiveId.length > 0 ? values.receiveId : undefined,
          receiveIdType: values.receiveId.length > 0 ? values.receiveIdType : undefined,
          withImage: values.withImage,
        })
        .then((result) => {
          setPushSubmitting(false);
          setPushTarget(null);
          setPushSignal((value) => value + 1);
          const via = result.via === 'app' ? '应用身份' : '群机器人';
          toast.success(
            `已通过${via}推送快照 #${result.snapshotId}，共 ${result.trendCount} 个方向（${result.format === 'interactive' ? '富文本卡片' : '纯文本'}）`,
            { hint: result.warning },
          );
        })
        .catch((cause: unknown) => {
          const code = (cause as { code?: ApiErrorCode }).code ?? null;
          const message = describeError(cause);
          setPushSubmitting(false);
          setPushError(message);
          setPushErrorCode(code);
          setPushSignal((value) => value + 1);
          toast.error(`推送失败：${message}`, { hint: errorHint(code) ?? undefined });
        });
    },
    [pushTarget, toast],
  );

  const pushSnapshotLabel = useMemo(() => {
    if (pushTarget === null) return '—';
    const found = snapshots.find((item) => item.id === pushTarget);
    return found ? snapshotLabel(found.id, found.createdAt, found.repoCount) : `#${pushTarget}`;
  }, [pushTarget, snapshots]);

  const value = useMemo<AppContextValue>(
    () => ({
      snapshots,
      snapshotsResource,
      selectedId,
      selectSnapshot,
      detail,
      ingest,
      runIngest,
      openPush,
      pushSignal,
    }),
    [snapshots, snapshotsResource, selectedId, selectSnapshot, detail, ingest, runIngest, openPush, pushSignal],
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      <PushDialog
        open={pushTarget !== null}
        snapshotId={pushTarget}
        snapshotHint={pushSnapshotLabel}
        submitting={pushSubmitting}
        error={pushError}
        errorHint={errorHint(pushErrorCode)}
        onClose={closePush}
        onSubmit={submitPush}
      />
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp 必须在 <AppProvider> 内使用');
  return context;
}
