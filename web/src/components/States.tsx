import type { JSX, ReactNode } from 'react';
import { Spinner } from './Spinner';
import { IconAlert, IconInbox, IconRefresh } from './Icons';

/** 区块级加载态。 */
export function LoadingBlock({ label = '加载中…', rows = 3 }: { label?: string; rows?: number }): JSX.Element {
  return (
    <div className="state-block state-block--loading">
      <Spinner size={18} label={label} />
      <p className="state-block__text">{label}</p>
      <div className="skeleton-rows" aria-hidden>
        {Array.from({ length: rows }, (_, index) => (
          <span key={index} className="skeleton-row" style={{ animationDelay: `${index * 90}ms` }} />
        ))}
      </div>
    </div>
  );
}

/** 区块级错误态（带重试）。 */
export function ErrorBlock({
  title = '加载失败',
  message,
  hint,
  onRetry,
  retrying = false,
}: {
  title?: string;
  message: string;
  hint?: string | null;
  onRetry?: () => void;
  retrying?: boolean;
}): JSX.Element {
  return (
    <div className="state-block state-block--error" role="alert">
      <span className="state-block__icon">
        <IconAlert size={20} />
      </span>
      <p className="state-block__title">{title}</p>
      <p className="state-block__text">{message}</p>
      {hint ? <p className="state-block__hint">{hint}</p> : null}
      {onRetry ? (
        <button type="button" className="btn btn--ghost btn--sm" onClick={onRetry} disabled={retrying}>
          {retrying ? <Spinner size={13} /> : <IconRefresh size={14} />}
          重试
        </button>
      ) : null}
    </div>
  );
}

/** 区块级空态。 */
export function EmptyBlock({
  title = '暂无数据',
  message,
  action,
}: {
  title?: string;
  message?: string;
  action?: ReactNode;
}): JSX.Element {
  return (
    <div className="state-block state-block--empty">
      <span className="state-block__icon">
        <IconInbox size={20} />
      </span>
      <p className="state-block__title">{title}</p>
      {message ? <p className="state-block__text">{message}</p> : null}
      {action}
    </div>
  );
}

/** 卡片外壳。 */
export function Panel({
  title,
  subtitle,
  actions,
  children,
  className = '',
  bodyClassName = '',
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}): JSX.Element {
  return (
    <section className={`panel ${className}`.trim()}>
      {title || actions ? (
        <header className="panel__head">
          <div className="panel__titles">
            {title ? <h2 className="panel__title">{title}</h2> : null}
            {subtitle ? <p className="panel__subtitle">{subtitle}</p> : null}
          </div>
          {actions ? <div className="panel__actions">{actions}</div> : null}
        </header>
      ) : null}
      <div className={`panel__body ${bodyClassName}`.trim()}>{children}</div>
    </section>
  );
}
