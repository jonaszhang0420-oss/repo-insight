import { useEffect, useMemo, useState, type JSX } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Spinner } from './Spinner';
import { IconHistory, IconRadar, IconRefresh, IconSend } from './Icons';
import { formatDuration, formatNumber, snapshotLabel, sourceLabel } from '../lib/format';

/** 顶栏：产品名 + 快照选择器 + 立即抓取 + 推送飞书（契约第十节 / 任务要求）。 */
export function TopBar(): JSX.Element {
  const { snapshots, selectedId, selectSnapshot, snapshotsResource, ingest, runIngest, openPush, detail } =
    useApp();
  const location = useLocation();

  const current = useMemo(
    () => snapshots.find((item) => item.id === selectedId) ?? null,
    [selectedId, snapshots],
  );

  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!ingest.running) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ingest.running]);
  const ingestElapsed = ingest.startedAt ? Math.max(0, Math.floor((now - ingest.startedAt) / 1000)) : 0;

  const onPushesRoute = location.pathname.startsWith('/pushes');

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <NavLink to={{ pathname: '/', search: location.search }} className="brand" aria-label="Repo Insight 首页">
          <span className="brand__mark" aria-hidden>
            <IconRadar size={18} />
          </span>
          <span className="brand__text">
            <span className="brand__name">Repo Insight</span>
            <span className="brand__tag">技术趋势雷达</span>
          </span>
        </NavLink>

        <nav className="topnav" aria-label="主导航">
          <NavLink
            to={{ pathname: '/', search: location.search }}
            end
            className={({ isActive }) => `topnav__link${isActive ? ' topnav__link--active' : ''}`}
          >
            仪表盘
          </NavLink>
          <NavLink
            to={{ pathname: '/pushes', search: location.search }}
            className={({ isActive }) => `topnav__link${isActive ? ' topnav__link--active' : ''}`}
          >
            <IconHistory size={14} />
            推送历史
          </NavLink>
        </nav>

        <div className="topbar__controls">
          <label className="snapshot-select">
            <span className="snapshot-select__label">快照</span>
            <select
              className="snapshot-select__input"
              value={selectedId ?? ''}
              onChange={(event) => {
                const next = Number.parseInt(event.target.value, 10);
                if (Number.isFinite(next)) selectSnapshot(next);
              }}
              disabled={snapshots.length === 0 || ingest.running}
              title={
                current
                  ? `${snapshotLabel(current.id, current.createdAt, current.repoCount)} · ${sourceLabel(current.source)}`
                  : '暂无快照'
              }
            >
              {snapshots.length === 0 ? <option value="">暂无快照</option> : null}
              {snapshots.map((snapshot) => (
                <option key={snapshot.id} value={snapshot.id}>
                  {snapshotLabel(snapshot.id, snapshot.createdAt, snapshot.repoCount)}
                </option>
              ))}
            </select>
            {snapshotsResource.loading ? <Spinner size={12} /> : null}
          </label>

          <button
            type="button"
            className="btn btn--primary"
            onClick={runIngest}
            disabled={ingest.running}
            title="从 GitHub 抓取最新热门仓库并生成新快照"
          >
            {ingest.running ? <Spinner size={14} /> : <IconRefresh size={14} />}
            {ingest.running ? `抓取中 ${ingestElapsed}s` : '立即抓取'}
          </button>

          <button
            type="button"
            className="btn btn--outline"
            onClick={() => {
              if (selectedId !== null) openPush(selectedId);
            }}
            disabled={selectedId === null || ingest.running}
            title={
              selectedId === null
                ? '没有可推送的快照'
                : `推送快照 #${selectedId} 到飞书`
            }
          >
            <IconSend size={14} />
            推送飞书
          </button>
        </div>
      </div>

      {ingest.running ? (
        <div className="topbar__progress" role="status" aria-live="polite">
          <span className="topbar__progress-bar" aria-hidden />
          <span className="topbar__progress-text">
            正在抓取 GitHub 数据（三个时间窗口逐个请求，通常需要 10~60 秒）… 已用时 {ingestElapsed}s
          </span>
        </div>
      ) : null}

      {ingest.error ? (
        <div className="topbar__banner topbar__banner--error" role="alert">
          <span>上次抓取失败：{ingest.error}</span>
          <button type="button" className="topbar__banner-close" onClick={runIngest} disabled={ingest.running}>
            重试
          </button>
        </div>
      ) : null}

      {!ingest.running && ingest.result ? (
        <div className="topbar__banner topbar__banner--ok">
          <span>
            抓取完成：快照 #{ingest.result.snapshotId} · {formatNumber(ingest.result.repoCount)} 个仓库 ·{' '}
            {ingest.result.windows.join(' / ')} · 耗时 {formatDuration(ingest.result.durationMs)}
            {ingest.result.warnings.length > 0 ? ` · ${ingest.result.warnings.length} 条警告` : ''}
          </span>
        </div>
      ) : null}

      {detail.loading && !detail.data && !ingest.running && !onPushesRoute ? (
        <div className="topbar__progress" role="status" aria-live="polite">
          <span className="topbar__progress-bar topbar__progress-bar--indeterminate" aria-hidden />
        </div>
      ) : null}
    </header>
  );
}
