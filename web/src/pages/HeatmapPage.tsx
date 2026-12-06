import { type JSX } from 'react';
import { useApp } from '../context/AppContext';
import { Heatmap } from '../components/Heatmap';
import { EmptyBlock, ErrorBlock, LoadingBlock } from '../components/States';
import { formatDateTime, sourceLabel } from '../lib/format';

/**
 * 独立热力图视图（?view=heatmap）。
 *
 * 只渲染标题 + 热力图 + 图例，用于 `npm run heatmap` 生成分享图片，
 * 也可直接当"看板模式"使用（去掉导航干扰）。
 */
export function HeatmapPage(): JSX.Element {
  const { detail, selectedId, snapshotsResource } = useApp();
  const data = detail.data;

  const error = detail.error ?? snapshotsResource.error;
  if (error) return <ErrorBlock message={error} />;
  if (!selectedId && !snapshotsResource.loading) return <EmptyBlock title="暂无快照" />;
  if (!data) {
    return (
      <div className="heatmap-standalone">
        <LoadingBlock label="正在加载热力图…" rows={3} />
      </div>
    );
  }

  return (
    <div className="heatmap-standalone" data-heatmap-snapshot={data.snapshot.id}>
      <header className="heatmap-standalone__head">
        <div className="heatmap-standalone__title">
          <span className="heatmap-standalone__mark" aria-hidden />
          <div>
            <h1>技术趋势热力图</h1>
            <p>
              最近 {data.snapshot.windows.join(' / ')} · {data.snapshot.repoCount} 个 GitHub 仓库 ·{' '}
              {data.trends.length} 个方向
            </p>
          </div>
        </div>
        <div className="heatmap-standalone__meta">
          <span>快照 #{data.snapshot.id}</span>
          <span className="heatmap-standalone__sep" aria-hidden>
            ·
          </span>
          <span>{formatDateTime(data.snapshot.createdAt)}</span>
        </div>
      </header>

      <Heatmap trends={data.trends} windows={data.snapshot.windows} />

      <footer className="heatmap-standalone__foot">
        {sourceLabel(data.snapshot.source)} · 每个窗口内最热方向为 100 分
      </footer>
    </div>
  );
}
