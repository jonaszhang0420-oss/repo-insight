import type { JSX } from 'react';
import type { RepoEntry } from '../types';
import { formatCompact, formatHeat, formatNumber } from '../lib/format';
import { softTint } from '../lib/heat';
import { IconExternal, IconStar } from './Icons';
import { EmptyBlock } from './States';

export interface RepoRow extends RepoEntry {
  /** 仓库所属方向（仪表盘聚合列表里展示）。 */
  trendName?: string;
  trendColor?: string;
}

/**
 * 仓库列表 —— 仪表盘 Top 仓库与方向详情共用。
 * 不引入图表库，全部原生 DOM。
 */
export function RepoList({
  repos,
  limit,
  showTrend = false,
  emptyTitle = '暂无仓库',
  emptyMessage,
}: {
  repos: RepoRow[];
  limit?: number;
  showTrend?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
}): JSX.Element {
  if (repos.length === 0) {
    return <EmptyBlock title={emptyTitle} message={emptyMessage} />;
  }

  const rows = limit ? repos.slice(0, limit) : repos;

  return (
    <ol className="repo-list">
      {rows.map((repo, index) => (
        <li key={`${repo.fullName}-${index}`} className="repo-item">
          <span className="repo-item__rank" aria-hidden>
            {index + 1}
          </span>
          <div className="repo-item__main">
            <div className="repo-item__title-row">
              <a
                className="repo-item__name"
                href={repo.url}
                target="_blank"
                rel="noreferrer noopener"
                title={`在 GitHub 打开 ${repo.fullName}`}
              >
                {repo.fullName}
                <IconExternal size={12} />
              </a>
              {showTrend && repo.trendName ? (
                <span
                  className="repo-item__trend"
                  style={
                    repo.trendColor
                      ? { color: repo.trendColor, background: softTint(repo.trendColor, 15) }
                      : undefined
                  }
                >
                  {repo.trendName}
                </span>
              ) : null}
            </div>
            {repo.description ? (
              <p className="repo-item__desc" title={repo.description}>
                {repo.description}
              </p>
            ) : null}
          </div>
          <div className="repo-item__meta">
            <span className="repo-item__stars" title={`${formatNumber(repo.stars)} stars`}>
              <IconStar size={12} />
              {formatCompact(repo.stars)}
            </span>
            {repo.language ? <span className="repo-item__lang">{repo.language}</span> : null}
            <span className="repo-item__heat" title="仓库热度分（契约第五节公式）">
              {formatHeat(repo.heat)}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
