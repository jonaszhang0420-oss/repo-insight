import { useMemo, type JSX } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Heatmap } from '../components/Heatmap';
import { LanguageBars } from '../components/LanguageBars';
import { ReleasesPanel } from '../components/ReleasesPanel';
import { RepoList } from '../components/RepoList';
import { buildDashboardCards, StatCards } from '../components/StatCards';
import { EmptyBlock, ErrorBlock, LoadingBlock, Panel } from '../components/States';
import { formatDateTime, sourceLabel } from '../lib/format';
import type { Trend } from '../types';

export function DashboardPage(): JSX.Element {
  const navigate = useNavigate();
  const { detail, snapshots, selectedId, snapshotsResource, ingest, runIngest } = useApp();

  const data = detail.data;

  const fastestTrend = useMemo<Trend | null>(() => {
    if (!data?.summary.fastestGrowing) return null;
    return data.trends.find((trend) => trend.id === data.summary.fastestGrowing) ?? null;
  }, [data]);

  const topTrend = useMemo<Trend | null>(() => {
    if (!data) return null;
    if (data.summary.topTrendId) {
      const found = data.trends.find((trend) => trend.id === data.summary.topTrendId);
      if (found) return found;
    }
    return data.trends[0] ?? null;
  }, [data]);

  const cards = useMemo(() => {
    if (!data) return null;
    return buildDashboardCards({
      repoCount: data.snapshot.repoCount,
      trendCount: data.trends.length,
      topTrendName: topTrend?.name ?? data.summary.topTrendName,
      topTrendHeat: topTrend?.heat ?? null,
      topTrendColor: topTrend?.color ?? null,
      fastestName: fastestTrend?.name ?? null,
      fastestColor: fastestTrend?.color ?? null,
      onOpenTop: topTrend ? () => navigate(`/trend/${topTrend.id}?s=${data.snapshot.id}`) : null,
      onOpenFastest: fastestTrend ? () => navigate(`/trend/${fastestTrend.id}?s=${data.snapshot.id}`) : null,
      topStars: topTrend?.totalStars ?? 0,
    });
  }, [data, fastestTrend, navigate, topTrend]);


  /* 空库：还没有任何快照 —— 引导抓取。 */
  if (!snapshotsResource.loading && snapshots.length === 0 && !snapshotsResource.error) {
    return (
      <div className="page">
        <Panel>
          <EmptyBlock
            title="还没有任何快照"
            message="点击「立即抓取」从 GitHub 拉取近期热门仓库并生成趋势方向。"
            action={
              <button
                type="button"
                className="btn btn--primary"
                onClick={runIngest}
                disabled={ingest.running}
              >
                {ingest.running ? '抓取中…' : '立即抓取'}
              </button>
            }
          />
        </Panel>
      </div>
    );
  }

  if (snapshotsResource.error && snapshots.length === 0) {
    return (
      <div className="page">
        <Panel>
          <ErrorBlock
            title="无法加载快照列表"
            message={snapshotsResource.error}
            hint={snapshotsResource.hint}
            onRetry={snapshotsResource.reload}
            retrying={snapshotsResource.loading}
          />
        </Panel>
      </div>
    );
  }

  if (detail.loading && !data) {
    return (
      <div className="page">
        <LoadingBlock label="正在加载快照数据…" rows={4} />
      </div>
    );
  }

  if (detail.error && !data) {
    return (
      <div className="page">
        <Panel>
          <ErrorBlock
            title="快照加载失败"
            message={detail.error}
            hint={detail.hint}
            onRetry={detail.reload}
            retrying={detail.loading}
          />
        </Panel>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="page">
        <Panel>
          <EmptyBlock title="没有可展示的快照" message="请选择其它快照或重新抓取。" />
        </Panel>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page__meta">
        <span>
          快照 <strong>#{data.snapshot.id}</strong>
        </span>
        <span className="page__meta-sep" aria-hidden>
          ·
        </span>
        <span>{formatDateTime(data.snapshot.createdAt)}</span>
        <span className="page__meta-sep" aria-hidden>
          ·
        </span>
        <span className={`pill pill--${data.snapshot.source === 'github' ? 'live' : 'demo'}`}>
          {sourceLabel(data.snapshot.source)}
        </span>
        {detail.loading ? <span className="page__meta-loading">刷新中…</span> : null}
        {selectedId === null ? null : (
          <button
            type="button"
            className="page__meta-refresh"
            onClick={detail.reload}
            disabled={detail.loading}
          >
            刷新数据
          </button>
        )}
      </div>

      {cards ? <StatCards cards={cards} /> : null}

      <Panel
        title="方向热度热力图"
        subtitle="行 = 趋势方向（按总热度倒序）· 列 = 时间窗口 · 颜色深浅代表该窗口内归一化热度"
        actions={
          <div className="heatmap-window-hint">
            {data.snapshot.windows.map((window) => (
              <span key={window} className="pill pill--window">
                {window}
              </span>
            ))}
          </div>
        }
        bodyClassName="panel__body--flush"
      >
        <Heatmap
          trends={data.trends}
          windows={data.snapshot.windows}
          onSelectTrend={(id) => navigate(`/trend/${id}?s=${data.snapshot.id}`)}
        />
      </Panel>

      <Panel
        title="Top 仓库"
        subtitle="全部入样仓库按热度排序，列出前 12 个"
        bodyClassName="panel__body--tight"
      >
        <RepoList repos={data.topRepos} showTrend emptyTitle="暂无仓库数据" />
      </Panel>

      <div className="grid-2">
        <Panel
          title="语言分布"
          subtitle="按仓库数量倒序 · 右侧为 stars 总量"
          bodyClassName="panel__body--tight"
        >
          <LanguageBars languages={data.languages} />
        </Panel>

        <Panel
          title="窗口亮点"
          subtitle="每个时间窗口内热度最高的方向"
          bodyClassName="panel__body--tight"
        >
          <ul className="highlight-list">
            {data.snapshot.windows.map((window) => {
              const trendId = data.summary.windowHighlights[window] ?? null;
              const trend = trendId ? data.trends.find((item) => item.id === trendId) ?? null : null;
              return (
                <li key={window} className="highlight-item">
                  <span className="highlight-item__window">{window}</span>
                  {trend ? (
                    <button
                      type="button"
                      className="highlight-item__btn"
                      onClick={() => navigate(`/trend/${trend.id}?s=${data.snapshot.id}`)}
                    >
                      <span className="highlight-item__dot" style={{ background: trend.color }} aria-hidden />
                      <span className="highlight-item__name">{trend.name}</span>
                      <span className="highlight-item__heat">{trend.byWindow[window] === null ? '—' : trend.byWindow[window]?.toFixed(1)}</span>
                    </button>
                  ) : (
                    <span className="highlight-item__empty">该窗口无数据</span>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      {data.releases ? (
        <Panel
          title="当天发布"
          subtitle="本次快照样本内的新建仓库 · 按北京时间统计"
          bodyClassName="panel__body--tight"
        >
          <ReleasesPanel releases={data.releases} />
        </Panel>
      ) : null}


    </div>
  );
}
