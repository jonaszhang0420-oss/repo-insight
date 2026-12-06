import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
  type ReactNode,
} from 'react';
import { IconAlert, IconCheck, IconInfo } from './Icons';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastOptions {
  /** 额外一行补充说明（例如错误码建议）。 */
  hint?: string;
  /** 毫秒，默认按 tone 决定。 */
  durationMs?: number;
}

interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
  hint?: string;
}

interface ToastContextValue {
  notify: (tone: ToastTone, message: string, options?: ToastOptions) => void;
  success: (message: string, options?: ToastOptions) => void;
  error: (message: string, options?: ToastOptions) => void;
  info: (message: string, options?: ToastOptions) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const DEFAULT_DURATION: Record<ToastTone, number> = {
  success: 3_500,
  info: 3_500,
  error: 6_500,
};

/** 全局 toast 容器。 */
export function ToastProvider({ children }: { children: ReactNode }): JSX.Element {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const timers = useRef<number[]>([]);

  const dismiss = useCallback((id: number): void => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (tone: ToastTone, message: string, options?: ToastOptions): void => {
      seq.current += 1;
      const id = seq.current;
      const duration = options?.durationMs ?? DEFAULT_DURATION[tone];
      setItems((prev) => [...prev.slice(-3), { id, tone, message, hint: options?.hint }]);
      const timer = window.setTimeout(() => dismiss(id), duration);
      timers.current.push(timer);
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending) window.clearTimeout(timer);
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      notify,
      success: (message, options) => notify('success', message, options),
      error: (message, options) => notify('error', message, options),
      info: (message, options) => notify('info', message, options),
    }),
    [notify],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" role="region" aria-live="polite" aria-label="通知">
        {items.map((item) => (
          <div key={item.id} className={`toast toast--${item.tone}`} role="status">
            <span className="toast__icon" aria-hidden>
              {item.tone === 'success' ? <IconCheck size={16} /> : null}
              {item.tone === 'error' ? <IconAlert size={16} /> : null}
              {item.tone === 'info' ? <IconInfo size={16} /> : null}
            </span>
            <div className="toast__body">
              <div className="toast__message">{item.message}</div>
              {item.hint ? <div className="toast__hint">{item.hint}</div> : null}
            </div>
            <button
              type="button"
              className="toast__close"
              onClick={() => dismiss(item.id)}
              aria-label="关闭通知"
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** 取用 toast；必须在 ToastProvider 内调用。 */
export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast 必须在 <ToastProvider> 内使用');
  return context;
}
