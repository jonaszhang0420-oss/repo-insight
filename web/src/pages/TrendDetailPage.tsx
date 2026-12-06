import { useMemo, type JSX } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useTrendDefinitions } from '../hooks/useApi';
import { Heatmap } from '../components/Heatmap';
import { RepoList } from '../components/RepoList';
import { WindowCompare } from '../components/WindowCompare';
import { EmptyBlock, ErrorBlock, LoadingBlock, Panel } from '../components/States';
import { IconChevronLeft } from '../components/Icons';
import { formatCompact, formatHeat, formatNumber } from '../lib/format';
import { softBorder, softTint } from '../lib/heat';
import type { Trend, TrendDefinition } from '../types';

/** 该方向下全部仓库（跨窗口按 fullName 去重），按仓库热度倒序，最多 20 个（契约第十节）。 */
function collectTrendRepos(trend: Trend, limit = 20): Trend['topRepos'] {
  const seen = new Set<string>();
  const rows: Trend['topRepos'] = [];
  for (const repo of trend.topRepos) {
    if (seen.has(repo.fullName)) continue;
    seen.add(repo.fullName);
    rows.push(repo);
  }
  rows.sort((a, b) => b.heat - a.heat);
  return rows.slice(0, limit);
}

/** 从方向名 + 仓库文本里统计命中的关键词（用于「关键词命中」区块）。 */
function computeKeywordHits(
  definition: TrendDefinition | null,
  trend: Trend,
): { keyword: string; hits: number }[] {
  if (!definition) return [];
  const haystacks = trend.topRepos.map((repo) =>
    `${repo.fullName} ${repo.description ?? ''} ${repo.language ?? ''}`.toLowerCase(),
  );
  return definition.keywords
    .map((keyword) => {
      const needle = keyword.toLowerCase();
      const hits = haystacks.filter((text) => text.includes(needle)).length;
      return { keyword, hits };
    })
    .filter((item) => item.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.keyword.localeCompare(b.keyword));
}

export function TrendDetailPage(): JSX.Element {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { detail, selectedId } = useApp();
  const search = selectedId ? `?s=${selectedId}` : '';
  const definitions = useTrendDefinitions();

  const data = detail.data;
  const trend = useMemo<Trend | null>(() => {
    if (!data || !id) return null;
    return data.trends.find((item) => item.id === id) ?? null;
  }, [data, id]);

  const definition = useMemo<TrendDefinition | null>(() => {
    if (!id) return null;
    return (definitions.data ?? []).find((item) => item.id === id) ?? null;
  }, [definitions.data, id]);

  const keywordHits = useMemo(
    () => (trend ? computeKeywordHits(definition, trend) : []),
    [definition, trend],
  );

  const repos = useMemo(() => (trend ? collectTrendRepos(trend, 20) : []), [trend]);

  const backLink = (
    <Link to={{ pathname: '/', search }} className="back-link">
      <IconChevronLeft size={14} />
      返回仪表盘
    </Link>
  );

  if (detail.loading && !data) {
    return (
      <div className="page">
        <LoadingBlock label="正在加载方向详情…" rows={4} />
      </div>
    );
  }

  if (detail.error && !data) {
    return (
      <div className="page">
        <Panel>
          <ErrorBlock
            title="加载失败"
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
          <EmptyBlock title="没有快照数据" message="请先在仪表盘选择或抓取一个快照。" action={backLink} />
        </Panel>
      </div>
    );
  }

  if (!trend) {
    return (
      <div className="page">
        <Panel>
          <EmptyBlock
            title="方向不存在"
            message={`快照 #${data.snapshot.id} 中找不到方向「${id ?? ''}」。该方向可能没有任何命中仓库。`}
            action={
              <div className="inline-actions">
                {backLink}
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => navigate('/pushes' + search)}>
                  查看推送历史
                </button>
              </div>
            }
          />
        </Panel>
      </div>
    );
  }

  const color = definition?.color ?? trend.color;
  const peakWindow = data.snapshot.windows.reduce<{ window: string; heat: number } | null>(
    (best, window) => {
      const heat = trend.byWindow[window];
      if (heat === null) return best;
      if (!best || heat > best.heat) return { window, heat };
      return best;
    },
    null,
  );

  return (
    <div className="page">
      <div className="page__meta">
        {backLink}
      </div>

      <Panel
        className="trend-hero"
        bodyClassName="panel__body--tight"
      >
        <div className="trend-hero__inner">
          <span
            className="trend-hero__swatch"
            style={{ background: color, boxShadow: `0 0 0 1px ${softBorder(color, 40)}` }}
            aria-hidden
          />
          <div className="trend-hero__text">
            <h1 className="trend-hero__name">{trend.name}</h1>
            <p className="trend-hero__id">
              方向 id：<code>{trend.id}</code>
            </p>
          </div>
          <div className="trend-hero__metrics">
            <div className="trend-hero__metric">
              <span className="trend-hero__metric-label">总热度</span>
              <span className="trend-hero__metric-value" style={{ color }}>
                {formatHeat(trend.heat)}
              </span>
            </div>
            <div className="trend-hero__metric">
              <span className="trend-hero__metric-label">仓库数</span>
              <span className="trend-hero__metric-value">{formatNumber(trend.repoCount)}</span>
            </div>
            <div className="trend-hero__metric">
              <span className="trend-hero__metric-label">总 stars</span>
              <span className="trend-hero__metric-value" title={formatNumber(trend.totalStars)}>
                {formatCompact(trend.totalStars)}
              </span>
            </div>
            {peakWindow ? (
              <div className="trend-hero__metric">
                <span className="trend-hero__metric-label">峰值窗口</span>
                <span className="trend-hero__metric-value">{peakWindow.window}</span>
              </div>
            ) : null}
          </div>
        </div>
      </Panel>

      <div className="grid-2">
        <Panel title="三窗口热度对比" subtitle="窗口内独立归一化到 0~100" bodyClassName="panel__body--tight">
          <WindowCompare trend={trend} windows={data.snapshot.windows} />
        </Panel>

        <Panel
          title="命中关键词"
          subtitle={
            definition
              ? `来自 GET /api/trends/definitions（共 ${definition.keywords.length} 个关键词）`
              : '正在获取方向定义…'
          }
          bodyClassName="panel__body--tight"
        >
          {definitions.loading ? (
            <LoadingBlock label="加载方向定义…" rows={2} />
          ) : definitions.error ? (
            <ErrorBlock
              title="方向定义加载失败"
              message={definitions.error}
              hint={definitions.hint}
              onRetry={definitions.reload}
              retrying={definitions.loading}
            />
          ) : keywordHits.length === 0 ? (
            <EmptyBlock
              title="没有可展示的关键词命中"
              message={
                definition
                  ? '该方向的关键词未出现在快照返回的 Top 仓库文本中（服务端只回传每方向最多 5 个仓库）。'
                  : '未取到该方向的关键词定义。'
              }
            />
          ) : (
            <div className="keyword-cloud">
              {keywordHits.map((item) => (
                <span
                  key={item.keyword}
                  className="keyword-chip"
                  style={{
                    color,
                    background: softTint(color, Math.min(10 + item.hits * 8, 32)),
                    borderColor: softBorder(color, 30),
                  }}
                  title={`命中 ${item.hits} 个仓库`}
                >
                  {item.keyword}
                  <span className="keyword-chip__count">{item.hits}</span>
                </span>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Panel
        title="该方向 Top 仓库"
        subtitle="按仓库热度分倒序 · 契约 6.4 规定每方向 topRepos 最多 5 个，此处即为接口返回的全部仓库"
        bodyClassName="panel__body--tight"
      >
        <RepoList repos={repos} emptyTitle="该方向暂无仓库" />
      </Panel>

      <Panel
        title="方向在矩阵中的位置"
        subtitle="当前快照全部方向的热度矩阵，本方向已高亮"
        bodyClassName="panel__body--flush"
      >
        <Heatmap
          trends={data.trends}
          windows={data.snapshot.windows}
          onSelectTrend={(trendId) => navigate(`/trend/${trendId}${search}`)}
          showLegend={false}
          highlightId={trend.id}
        />
      </Panel>
    </div>
  );
}
