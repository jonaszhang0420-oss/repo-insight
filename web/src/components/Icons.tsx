/**
 * 内联 SVG 图标集 —— 不引入任何图标库（禁止新增依赖）。
 */
import type { JSX, SVGProps } from 'react';

export type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function base({ size = 16, ...rest }: IconProps): SVGProps<SVGSVGElement> {
  return {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    focusable: false,
    ...rest,
  };
}

export function IconRadar(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4.5" />
      <path d="M12 12 18.4 7.2" />
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconRefresh(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="M20 11a8 8 0 1 0-2.6 6" />
      <path d="M20 5v6h-6" />
    </svg>
  );
}

export function IconSend(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="M4.5 12 20 4.5 14.5 20l-3-6.2L4.5 12Z" />
    </svg>
  );
}

export function IconExternal(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="M14 4h6v6" />
      <path d="M20 4 11 13" />
      <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </svg>
  );
}

export function IconClose(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function IconChevronLeft(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="M14.5 5 8 12l6.5 7" />
    </svg>
  );
}

export function IconAlert(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="M12 4.5 21 20H3l9-15.5Z" />
      <path d="M12 10v4.5" />
      <circle cx="12" cy="17.4" r=".9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconCheck(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="M4.5 12.5 9.5 17.5 19.5 6.5" />
    </svg>
  );
}

export function IconInfo(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6" />
      <circle cx="12" cy="7.6" r=".9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconStar(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="m12 4 2.5 5.1 5.6.8-4 4 .9 5.6L12 16.9 7 19.5l.9-5.6-4-4 5.6-.8L12 4Z" />
    </svg>
  );
}

export function IconTrendUp(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="M3.5 17.5 9.5 11l3.5 3.5L20.5 7" />
      <path d="M15.5 7h5v5" />
    </svg>
  );
}

export function IconGrid(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.4" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.4" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.4" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.4" />
    </svg>
  );
}

export function IconLayers(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8 12 3.5Z" />
      <path d="m4.6 12.6 7.4 4 7.4-4" />
      <path d="m4.6 16.9 7.4 4 7.4-4" />
    </svg>
  );
}

export function IconHistory(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="M3.8 12a8.2 8.2 0 1 0 2.4-5.8" />
      <path d="M3.5 4.5v5h5" />
      <path d="M12 8v4.4l3 1.8" />
    </svg>
  );
}

export function IconInbox(props: IconProps): JSX.Element {
  return (
    <svg {...base(props)}>
      <path d="M3.5 13.5 6 5.2A1.6 1.6 0 0 1 7.5 4h9a1.6 1.6 0 0 1 1.5 1.2l2.5 8.3" />
      <path d="M3.5 13.5h4l1.2 2.4h6.6l1.2-2.4h4v4.1a1.4 1.4 0 0 1-1.4 1.4H4.9a1.4 1.4 0 0 1-1.4-1.4v-4.1Z" />
    </svg>
  );
}
