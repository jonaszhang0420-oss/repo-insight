import type { JSX } from 'react';

interface SpinnerProps {
  size?: number;
  /** 无障碍标签；不传则视为纯装饰。 */
  label?: string;
}

/** 加载转圈（纯 CSS 动画）。 */
export function Spinner({ size = 16, label }: SpinnerProps): JSX.Element {
  return (
    <span
      className="spinner"
      style={{ width: size, height: size }}
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
