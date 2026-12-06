import type { JSX, ReactNode } from 'react';
import { formatCompact, formatNumber } from '../lib/format';
import { softTint } from '../lib/heat';
import { IconGrid, IconLayers, IconStar, IconTrendUp } from './Icons';

export interface StatCard {
  key: string;
  label: string;
  value: string;
  /** 主数值右侧的轻量单位/补充。 */
  unit?: string;
  hint?: string;
  icon: ReactNode;
  /** 主色（用于图标底色与左侧强调线）。 */
  color?: string;
  /** 可点击（如跳转到方向详情）。 */
  onClick?: () => void;
}

interface StatCardsProps {
  cards: StatCard[];
  loading?: boolean;
}

/** 顶部统计卡行。 */
export function StatCards({ cards, loading = false }: StatCardsProps): JSX.Element {
  return (
    <div className="stat-row">
      {cards.map((card) => {
        const content = (
          <>
            <span
              className="stat-card__icon"
              style={card.color ? { color: card.color, background: softTint(card.color) } : undefined}
              aria-hidden
            >
              {card.icon}
            </span>
            <span className="stat-card__text">
              <span className="stat-card__label">{card.label}</span>
              <span className="stat-card__value">
                {loading ? (
                  <span className="stat-card__skeleton" aria-hidden />
                ) : (
                  <span className="stat-card__value-text" title={card.value}>
                    {card.value}
                  </span>
                )}
                {!loading && card.unit ? <span className="stat-card__unit">{card.unit}</span> : null}
              </span>
              {card.hint ? <span className="stat-card__hint">{card.hint}</span> : null}
            </span>
          </>
        );

        const className = `stat-card${card.onClick ? ' stat-card--link' : ''}`;

        return card.onClick ? (
          <button key={card.key} type="button" className={className} onClick={card.onClick}>
            {content}
          </button>
        ) : (
          <div key={card.key} className={className}>
            {content}
          </div>
        );
      })}
    </div>
  );
}

/** 生成仪表盘四张卡的便捷构造器。 */
export function buildDashboardCards(input: {
  repoCount: number;
  trendCount: number;
  topTrendName: string | null;
  topTrendHeat: number | null;
  topTrendColor: string | null;
  fastestName: string | null;
  fastestColor: string | null;
  onOpenTop: (() => void) | null;
  onOpenFastest: (() => void) | null;
  topStars: number;
}): StatCard[] {
  return [
    {
      key: 'repos',
      label: '仓库样本数',
      value: formatNumber(input.repoCount),
      icon: <IconLayers size={18} />,
      hint: '跨时间窗口去重后的 GitHub 仓库',
    },
    {
      key: 'trends',
      label: '趋势方向数',
      value: formatNumber(input.trendCount),
      icon: <IconGrid size={18} />,
      hint: '至少命中 1 个仓库的方向',
    },
    {
      key: 'top',
      label: '最热方向',
      value: input.topTrendName ?? '—',
      unit: input.topTrendHeat === null ? undefined : `热度 ${input.topTrendHeat.toFixed(1)}`,
      icon: <IconStar size={18} />,
      color: input.topTrendColor ?? undefined,
      hint: input.topTrendName ? `${formatCompact(input.topStars)} stars` : '暂无数据',
      onClick: input.onOpenTop ?? undefined,
    },
    {
      key: 'fastest',
      label: '短窗口相对最热',
      value: input.fastestName ?? '—',
      icon: <IconTrendUp size={18} />,
      color: input.fastestColor ?? undefined,
      hint: '比较短、长窗口的相对热度；缺少可比样本时留空',
      onClick: input.onOpenFastest ?? undefined,
    },
  ];
}
