import type { JSX } from 'react';
import type { Trend, WindowKey } from '../types';
import { WINDOW_HINTS, WINDOW_LABELS } from '../types';
import { formatHeat, formatNumber } from '../lib/format';
import { heatCellBackground, windowHeat } from '../lib/heat';

/**
 * 方向详情的「三窗口热度对比」。
 * 契约第十节：/trend/:id 需要展示三个窗口的热度对比。
 */
export function WindowCompare({
  trend,
  windows,
}: {
  trend: Trend;
  windows: WindowKey[];
}): JSX.Element {
  const visible = windows.length > 0 ? windows : (['7d', '30d', '90d'] as WindowKey[]);
  const values = visible.map((window) => windowHeat(trend.byWindow, window));
  const numeric = values.filter((value): value is number => value !== null);
  const peak = numeric.length > 0 ? Math.max(...numeric) : 0;

  return (
    <div className="window-compare">
      {visible.map((window, index) => {
        const heat = values[index];
        const isPeak = heat !== null && heat === peak && numeric.length > 1;
        return (
          <div
            key={window}
            className={`window-compare__col${isPeak ? ' window-compare__col--peak' : ''}`}
          >
            <div className="window-compare__head">
              <span className="window-compare__window">{window}</span>
              {isPeak ? <span className="badge badge--hot">峰值</span> : null}
            </div>
            <div className="window-compare__track">
              <div
                className="window-compare__bar"
                style={{
                  background:
                    heat === null
                      ? 'var(--cell-empty-bg)'
                      : heatCellBackground(trend.color, heat),
                  height: `${heat === null ? 6 : Math.max(8, (heat / 100) * 100)}%`,
                }}
                title={WINDOW_HINTS[window]}
              />
            </div>
            <div className="window-compare__value">
              {heat === null ? '—' : formatHeat(heat)}
              {heat === null ? null : <span className="window-compare__unit">/100</span>}
            </div>
            <div className="window-compare__label">{WINDOW_LABELS[window]}</div>
          </div>
        );
      })}
      <div className="window-compare__meta">
        <span>方向总热度</span>
        <strong>{formatHeat(trend.heat)}</strong>
        <span className="window-compare__sep" aria-hidden>
          ·
        </span>
        <span>{formatNumber(trend.repoCount)} 个仓库</span>
        <span className="window-compare__sep" aria-hidden>
          ·
        </span>
        <span>{formatNumber(trend.totalStars)} stars</span>
      </div>
    </div>
  );
}
