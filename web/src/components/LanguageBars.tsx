import type { JSX } from 'react';
import type { LanguageStat } from '../types';
import { formatCompact, formatNumber } from '../lib/format';
import { EmptyBlock } from './States';

/**
 * 语言分布条形图 —— 纯 DOM + CSS，不引入图表库。
 * 契约 6.4：languages 按 count 倒序，最多 12 条。
 */
export function LanguageBars({ languages }: { languages: LanguageStat[] }): JSX.Element {
  if (languages.length === 0) {
    return <EmptyBlock title="没有语言数据" message="该快照的仓库未标注语言。" />;
  }

  const maxCount = languages.reduce((max, item) => Math.max(max, item.count), 0) || 1;
  const totalCount = languages.reduce((sum, item) => sum + item.count, 0);

  return (
    <ul className="lang-bars">
      {languages.map((item, index) => {
        const ratio = item.count / maxCount;
        const share = totalCount > 0 ? (item.count / totalCount) * 100 : 0;
        return (
          <li key={item.language} className="lang-bar">
            <span className="lang-bar__name" title={item.language}>
              {item.language}
            </span>
            <span className="lang-bar__track">
              <span
                className="lang-bar__fill"
                style={{
                  width: `${Math.max(ratio * 100, 2)}%`,
                  // 头部几条更亮，尾部渐暗，形成层次。
                  opacity: Math.max(0.42, 1 - index * 0.055),
                }}
              />
            </span>
            <span className="lang-bar__value">
              {formatNumber(item.count)}
              <span className="lang-bar__share">{share.toFixed(1)}%</span>
            </span>
            <span className="lang-bar__stars" title={`${formatNumber(item.stars)} stars`}>
              {formatCompact(item.stars)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
