import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type JSX } from 'react';
import type { Trend, WindowKey } from '../types';
import { WINDOW_HINTS, WINDOW_LABELS } from '../types';
import { formatHeat, formatNumber } from '../lib/format';
import { HEAT_LEGEND_STOPS, heatCellBackground, heatCellTextColor, windowHeat } from '../lib/heat';
import { EmptyBlock } from './States';

/**
 * 方向 × 时间窗口 热度矩阵（契约第十节 · 热力图要求）。
 *
 * - 行 = 趋势方向，按 heat 倒序
 * - 列 = 7d / 30d / 90d
 * - 单元格背景色 = 方向主色 × 热度映射的透明度，格内显示热度分
 * - hover / focus 显示 tooltip：方向名、窗口、热度、仓库数
 * - 无数据（服务端 byWindow 为 null）显示「—」并置灰
 */

/** 服务端若额外下发「按窗口的仓库数」，优先使用；否则回落到方向级仓库数。 */
function perWindowRepoCount(trend: Trend, window: WindowKey): number | null {
  const record = trend as unknown as Record<string, unknown>;
  for (const field of ['byWindowRepoCount', 'byWindowRepoCounts', 'byWindowStats']) {
    const container = record[field];
    if (!container || typeof container !== 'object') continue;
    const value = (container as Record<string, unknown>)[window];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (value && typeof value === 'object') {
      const nested = (value as Record<string, unknown>)['repoCount'];
      if (typeof nested === 'number' && Number.isFinite(nested)) return nested;
    }
  }
  return null;
}

interface HoverState {
  trendId: string;
  window: WindowKey;
  left: number;
  top: number;
  placement: 'top' | 'bottom';
}

interface HeatmapProps {
  trends: Trend[];
  /** 快照实际包含的窗口（服务端可能少于三个）。 */
  windows: WindowKey[];
  /** 点击行 → 跳转方向详情。 */
  onSelectTrend?: (trendId: string) => void;
  /** 是否显示色阶图例，默认 true。 */
  showLegend?: boolean;
  /** 高亮某一行（方向详情页用）。 */
  highlightId?: string | null;
}

export function Heatmap({
  trends,
  windows,
  onSelectTrend,
  showLegend = true,
  highlightId = null,
}: HeatmapProps): JSX.Element {
  const [hover, setHover] = useState<HoverState | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [tipSize, setTipSize] = useState<{ width: number; height: number }>({ width: 200, height: 96 });

  // 行按总热度倒序（服务端已排序，这里再做一次防御性排序）。
  const rows = useMemo(
    () => [...trends].sort((a, b) => b.heat - a.heat),
    [trends],
  );

  const visibleWindows = useMemo<WindowKey[]>(
    () => (windows.length > 0 ? windows : (['7d', '30d', '90d'] as WindowKey[])),
    [windows],
  );

  /** 每列的最大热度，用于「列内最热」的轻微高亮。 */
  const columnPeak = useMemo<Record<string, number>>(() => {
    const peaks: Record<string, number> = {};
    for (const window of visibleWindows) {
      let peak = -1;
      for (const trend of rows) {
        const heat = windowHeat(trend.byWindow, window);
        if (heat !== null && heat > peak) peak = heat;
      }
      peaks[window] = peak;
    }
    return peaks;
  }, [rows, visibleWindows]);

  const hoveredTrend = useMemo(
    () => (hover ? rows.find((trend) => trend.id === hover.trendId) ?? null : null),
    [hover, rows],
  );

  useLayoutEffect(() => {
    const node = tipRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setTipSize((prev) =>
        Math.abs(prev.width - rect.width) < 1 && Math.abs(prev.height - rect.height) < 1
          ? prev
          : { width: rect.width, height: rect.height },
      );
    }
  }, [hoveredTrend, hover]);

  const showTip = useCallback(
    (trendId: string, windowKey: WindowKey, element: HTMLElement): void => {
      const rect = element.getBoundingClientRect();
      const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
      const tipWidth = Math.max(tipSize.width, 190);
      const half = tipWidth / 2;
      const centered = rect.left + rect.width / 2;
      const left = Math.min(Math.max(centered, half + 12), viewportWidth - half - 12);
      const placement: 'top' | 'bottom' = rect.top > tipSize.height + 24 ? 'top' : 'bottom';
      setHover({
        trendId,
        window: windowKey,
        left,
        top: placement === 'top' ? rect.top - 10 : rect.bottom + 10,
        placement,
      });
    },
    [tipSize.height, tipSize.width],
  );

  const hideTip = useCallback((): void => setHover(null), []);

  useEffect(() => {
    if (!hover) return;
    const onScroll = (): void => setHover(null);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [hover]);

  if (rows.length === 0) {
    return (
      <EmptyBlock
        title="该快照没有可展示的方向"
        message="所有方向均未命中任何仓库，请换一个快照或重新抓取。"
      />
    );
  }

  const hoveredHeat = hoveredTrend && hover ? windowHeat(hoveredTrend.byWindow, hover.window) : null;
  const hoveredCount = hoveredTrend && hover ? perWindowRepoCount(hoveredTrend, hover.window) : null;

  return (
    <div className="heatmap">
      <div className="heatmap__scroll">
        <table className="heatmap__table">
          <caption className="sr-only">
            趋势方向与时间窗口的热度矩阵：行为方向，列为 7 天 / 30 天 / 90 天窗口
          </caption>
          <thead>
            <tr>
              <th scope="col" className="heatmap__corner">
                方向
              </th>
              {visibleWindows.map((window) => (
                <th key={window} scope="col" className="heatmap__col" title={WINDOW_HINTS[window]}>
                  <span className="heatmap__col-window">{window}</span>
                  <span className="heatmap__col-label">{WINDOW_LABELS[window]}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((trend, rowIndex) => {
              const isTop = rowIndex === 0;
              const isHighlighted = highlightId !== null && trend.id === highlightId;
              const rowClassName = [
                'heatmap__row',
                isTop ? 'heatmap__row--top' : '',
                isHighlighted ? 'heatmap__row--highlight' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <tr key={trend.id} className={rowClassName}>
                  <th scope="row" className="heatmap__label">
                    {onSelectTrend ? (
                      <button
                        type="button"
                        className="heatmap__label-btn"
                        onClick={() => onSelectTrend(trend.id)}
                        title={`查看「${trend.name}」详情`}
                      >
                        <span className="heatmap__dot" style={{ background: trend.color }} aria-hidden />
                        <span className="heatmap__name">{trend.name}</span>
                        {isTop ? <span className="badge badge--hot">最热</span> : null}
                        <span className="heatmap__count">{formatNumber(trend.repoCount)}</span>
                      </button>
                    ) : (
                      <span className="heatmap__label-static">
                        <span className="heatmap__dot" style={{ background: trend.color }} aria-hidden />
                        <span className="heatmap__name">{trend.name}</span>
                        {isTop ? <span className="badge badge--hot">最热</span> : null}
                        <span className="heatmap__count">{formatNumber(trend.repoCount)}</span>
                      </span>
                    )}
                  </th>
                  {visibleWindows.map((window) => {
                    const heat = windowHeat(trend.byWindow, window);
                    const isPeak = heat !== null && heat > 0 && heat === columnPeak[window];
                    const count = perWindowRepoCount(trend, window);
                    return (
                      <td key={window} className="heatmap__cell-td">
                        <button
                          type="button"
                          className={
                            heat === null
                              ? 'heatmap__cell heatmap__cell--empty'
                              : isPeak
                                ? 'heatmap__cell heatmap__cell--peak'
                                : 'heatmap__cell'
                          }
                          style={
                            heat === null
                              ? undefined
                              : { background: heatCellBackground(trend.color, heat), color: heatCellTextColor(heat) }
                          }
                          aria-label={
                            heat === null
                              ? `${trend.name} · ${WINDOW_LABELS[window]}：无数据`
                              : `${trend.name} · ${WINDOW_LABELS[window]}：热度 ${formatHeat(heat)}，仓库 ${count ?? trend.repoCount}`
                          }
                          onMouseEnter={(event) => showTip(trend.id, window, event.currentTarget)}
                          onMouseLeave={hideTip}
                          onFocus={(event) => showTip(trend.id, window, event.currentTarget)}
                          onBlur={hideTip}
                          onClick={() => onSelectTrend?.(trend.id)}
                        >
                          {heat === null ? <span aria-hidden>—</span> : <span>{formatHeat(heat)}</span>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showLegend ? (
        <div className="heatmap__legend">
          <span className="heatmap__legend-label">热度</span>
          <span className="heatmap__legend-scale" aria-hidden>
            <span className="heatmap__legend-gradient" />
            <span className="heatmap__legend-stops">
              {HEAT_LEGEND_STOPS.map((stop) => (
                <span key={stop}>{stop}</span>
              ))}
            </span>
          </span>
          <span className="heatmap__legend-note">
            <span className="heatmap__legend-empty" aria-hidden />— 表示该方向在该窗口无数据
          </span>
        </div>
      ) : null}

      {hover && hoveredTrend ? (
        <div
          ref={tipRef}
          className={`heatmap-tip heatmap-tip--${hover.placement}`}
          style={{ left: hover.left, top: hover.top }}
          role="tooltip"
        >
          <div className="heatmap-tip__head">
            <span className="heatmap-tip__dot" style={{ background: hoveredTrend.color }} aria-hidden />
            <span className="heatmap-tip__name">{hoveredTrend.name}</span>
          </div>
          <dl className="heatmap-tip__grid">
            <dt>窗口</dt>
            <dd>
              {hover.window} · {WINDOW_LABELS[hover.window]}
            </dd>
            <dt>热度</dt>
            <dd className="heatmap-tip__heat">
              {hoveredHeat === null ? '无数据' : formatHeat(hoveredHeat)}
            </dd>
            <dt>仓库数</dt>
            <dd>
              {hoveredHeat === null
                ? '—'
                : hoveredCount === null
                  ? `${formatNumber(hoveredTrend.repoCount)}（全窗口）`
                  : formatNumber(hoveredCount)}
            </dd>
            <dt>总 stars</dt>
            <dd>{formatNumber(hoveredTrend.totalStars)}</dd>
          </dl>
          {hoveredHeat === null ? (
            <p className="heatmap-tip__foot">该方向在本窗口内没有命中仓库</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
