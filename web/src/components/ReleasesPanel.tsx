import type { JSX } from 'react';
import type { ReleaseDigest } from '../types';
import { formatCompact, formatNumber } from '../lib/format';

interface ReleasesPanelProps {
  releases: ReleaseDigest;
}

/** 简易柱状时间线（纯 CSS，无图表库）。 */
function Timeline({ series }: { series: ReleaseDigest['timeline']['series'] }): JSX.Element {
  const max = Math.max(1, ...series.map((p) => p.count));
  return (
    <div className="timeline">
      <div className="timeline__bars">
        {series.map((point) => {
          const height = point.count === 0 ? 2 : Math.max(4, (point.count / max) * 100);
          const isZero = point.count === 0;
          return (
            <div
              key={point.date}
              className={`timeline__col${isZero ? ' timeline__col--empty' : ''}`}
              title={`${point.date}：${point.count} 个新仓库`}
            >
              <span className="timeline__count">{point.count > 0 ? point.count : ''}</span>
              <div className="timeline__bar" style={{ height: `${height}%` }} />
              <span className="timeline__label">{point.date.slice(5)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 当天发布面板：回答「今天 GitHub 上新冒出来最多的是哪个方向」。
 */
export function ReleasesPanel({ releases }: ReleasesPanelProps): JSX.Element {
  const { today, timeline, repos, date } = releases;
  const isEmpty = today.count === 0;

  return (
    <div className="releases">
      <header className="releases__head">
        <div>
          <h3 className="releases__title">
            {isEmpty ? `${date} 新项目 0 个` : `${date} 新项目 ${today.count} 个`}
          </h3>
          <p className="releases__sub">
            {isEmpty
              ? '该快照的样本中没有这一天创建的仓库。'
              : `合计 ${formatCompact(today.totalStars)} stars · 反映当天在 GitHub 上新冒出来、且已有热度的项目`}
          </p>
        </div>
        {timeline.peak ? (
          <div className="releases__peak">
            <span className="releases__peak-label">峰值</span>
            <span className="releases__peak-value">{timeline.peak.count}</span>
            <span className="releases__peak-date">{timeline.peak.date.slice(5)}</span>
          </div>
        ) : null}
      </header>

      {!isEmpty && today.topTrends.length > 0 ? (
        <div className="releases__trends">
          <span className="releases__section-label">当天涉及最多的方向</span>
          <ul className="releases__trend-list">
            {today.topTrends.map((trend) => (
              <li key={trend.id} className="releases__trend-item">
                <span className="releases__trend-dot" style={{ background: trend.color }} aria-hidden />
                <span className="releases__trend-name">{trend.name}</span>
                <span className="releases__trend-count">{trend.count}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!isEmpty && repos.length > 0 ? (
        <div className="releases__repos">
          <span className="releases__section-label">当天最热新项目</span>
          <ul className="releases__repo-list">
            {repos.slice(0, 6).map((repo) => (
              <li key={repo.fullName} className="releases__repo">
                <a
                  className="releases__repo-name"
                  href={repo.url}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {repo.fullName}
                </a>
                <span className="releases__repo-meta">
                  {repo.language ? <span className="releases__repo-lang">{repo.language}</span> : null}
                  <span className="releases__repo-stars">★ {formatNumber(repo.stars)}</span>
                </span>
                {repo.description ? (
                  <span className="releases__repo-desc">{repo.description}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="releases__timeline">
        <span className="releases__section-label">
          近 {timeline.days} 天新增 · 日均 {timeline.average}
        </span>
        <Timeline series={timeline.series} />
      </div>
    </div>
  );
}
