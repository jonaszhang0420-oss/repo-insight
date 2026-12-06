import { useEffect, useId, useRef, useState, type JSX } from 'react';
import type { PushFormat } from '../types';
import { Spinner } from './Spinner';
import { IconClose, IconSend } from './Icons';

export interface PushDialogValues {
  mode: PushMode;
  /** 空字符串表示使用服务端 .env 配置。 */
  webhookUrl: string;
  format: PushFormat;
  /** 应用身份推送：留空走服务端配置。 */
  appId: string;
  appSecret: string;
  receiveId: string;
  receiveIdType: string;
  /** 是否把热力图图片内嵌到卡片（仅应用身份 + interactive 有效）。 */
  withImage: boolean;
}

export type PushMode = 'webhook' | 'app';

interface PushDialogProps {
  open: boolean;
  /** 目标快照，null 时禁用提交。 */
  snapshotId: number | null;
  /** 快照摘要文案（展示在对话框里确认目标）。 */
  snapshotHint: string;
  submitting: boolean;
  error: string | null;
  errorHint: string | null;
  /** 默认模式：服务端配置了应用凭据时用 app。 */
  defaultMode?: PushMode;
  onClose: () => void;
  onSubmit: (values: PushDialogValues) => void;
}

const RECEIVE_ID_TYPES = [
  { value: 'chat_id', label: '群聊 chat_id（oc_ 开头）' },
  { value: 'open_id', label: '用户 open_id（ou_ 开头）' },
  { value: 'email', label: '邮箱' },
  { value: 'user_id', label: 'user_id' },
] as const;

/**
 * 推送飞书对话框（契约 6.6）。
 *
 * 两种方式：
 * - 群机器人 Webhook：最简单，只需一个 URL
 * - 应用身份：可指定接收人，并把热力图图片内嵌进卡片
 *
 * 所有字段都可留空 —— 留空时服务端读取 .env 里的配置。
 */
export function PushDialog({
  open,
  snapshotId,
  snapshotHint,
  submitting,
  error,
  errorHint,
  defaultMode = 'webhook',
  onClose,
  onSubmit,
}: PushDialogProps): JSX.Element | null {
  const [mode, setMode] = useState<PushMode>(defaultMode);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [format, setFormat] = useState<PushFormat>('interactive');
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [receiveId, setReceiveId] = useState('');
  const [receiveIdType, setReceiveIdType] = useState('chat_id');
  const [withImage, setWithImage] = useState(true);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();
  const urlId = useId();

  useEffect(() => {
    if (!open) return;
    setMode(defaultMode);
    setWebhookUrl('');
    setFormat('interactive');
    setAppId('');
    setAppSecret('');
    setReceiveId('');
    setReceiveIdType('chat_id');
    setWithImage(true);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open, defaultMode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, submitting]);

  if (!open) return null;

  const canSubmit = snapshotId !== null && !submitting;

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={() => !submitting && onClose()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal__head">
          <h2 id={titleId} className="modal__title">
            推送报告到飞书
          </h2>
          <button
            type="button"
            className="modal__close"
            onClick={onClose}
            disabled={submitting}
            aria-label="关闭"
          >
            <IconClose size={16} />
          </button>
        </header>

        <form
          className="modal__body"
          onSubmit={(event) => {
            event.preventDefault();
            if (!canSubmit) return;
            onSubmit({
              mode,
              webhookUrl: mode === 'webhook' ? webhookUrl.trim() : '',
              format,
              appId: mode === 'app' ? appId.trim() : '',
              appSecret: mode === 'app' ? appSecret.trim() : '',
              receiveId: mode === 'app' ? receiveId.trim() : '',
              receiveIdType,
              withImage,
            });
          }}
        >
          <p className="modal__hint">
            目标快照：<strong>{snapshotHint}</strong>
          </p>

          <fieldset className="field field--radio" disabled={submitting}>
            <legend className="field__label">推送方式</legend>
            <label className="radio">
              <input
                type="radio"
                name="push-mode"
                value="webhook"
                checked={mode === 'webhook'}
                onChange={() => setMode('webhook')}
              />
              <span>
                群机器人 Webhook
                <span className="radio__hint">（最简单，只要一个地址）</span>
              </span>
            </label>
            <label className="radio">
              <input
                type="radio"
                name="push-mode"
                value="app"
                checked={mode === 'app'}
                onChange={() => setMode('app')}
              />
              <span>
                应用身份
                <span className="radio__hint">（可发图片、可指定接收人）</span>
              </span>
            </label>
          </fieldset>

          {mode === 'webhook' ? (
            <label className="field">
              <span className="field__label">Webhook 地址</span>
              <input
                id={urlId}
                ref={inputRef}
                className="field__input"
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder="留空则使用服务端配置的 FEISHU_WEBHOOK"
                value={webhookUrl}
                onChange={(event) => setWebhookUrl(event.target.value)}
                disabled={submitting}
              />
              <span className="field__help">
                形如 https://open.feishu.cn/open-apis/bot/v2/hook/xxxx ；留空走服务端 .env。
              </span>
            </label>
          ) : (
            <>
              <label className="field">
                <span className="field__label">接收者 ID</span>
                <input
                  ref={inputRef}
                  className="field__input"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="留空则使用服务端配置的 FEISHU_RECEIVE_ID"
                  value={receiveId}
                  onChange={(event) => setReceiveId(event.target.value)}
                  disabled={submitting}
                />
              </label>

              <label className="field">
                <span className="field__label">接收者类型</span>
                <select
                  className="field__input"
                  value={receiveIdType}
                  onChange={(event) => setReceiveIdType(event.target.value)}
                  disabled={submitting}
                >
                  {RECEIVE_ID_TYPES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
                <span className="field__help">
                  群聊用 chat_id；发给个人用 open_id 或邮箱。
                </span>
              </label>

              <div className="field-row">
                <label className="field">
                  <span className="field__label">App ID</span>
                  <input
                    className="field__input"
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="留空走服务端配置"
                    value={appId}
                    onChange={(event) => setAppId(event.target.value)}
                    disabled={submitting}
                  />
                </label>
                <label className="field">
                  <span className="field__label">App Secret</span>
                  <input
                    className="field__input"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="留空走服务端配置"
                    value={appSecret}
                    onChange={(event) => setAppSecret(event.target.value)}
                    disabled={submitting}
                  />
                </label>
              </div>

              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={withImage}
                  onChange={(event) => setWithImage(event.target.checked)}
                  disabled={submitting || format !== 'interactive'}
                />
                <span>
                  内嵌热力图图片
                  <span className="radio__hint">（先为当前快照运行 npm run heatmap -- 快照编号）</span>
                </span>
              </label>
            </>
          )}

          <fieldset className="field field--radio" disabled={submitting}>
            <legend className="field__label">消息格式</legend>
            <label className="radio">
              <input
                type="radio"
                name="push-format"
                value="interactive"
                checked={format === 'interactive'}
                onChange={() => setFormat('interactive')}
              />
              <span>
                富文本卡片
                <span className="radio__hint">（推荐，带标题与分块）</span>
              </span>
            </label>
            <label className="radio">
              <input
                type="radio"
                name="push-format"
                value="text"
                checked={format === 'text'}
                onChange={() => setFormat('text')}
              />
              <span>
                纯文本
                <span className="radio__hint">（简单列表）</span>
              </span>
            </label>
          </fieldset>

          {error ? (
            <div className="modal__error" role="alert">
              <p className="modal__error-title">{error}</p>
              {errorHint ? <p className="modal__error-hint">{errorHint}</p> : null}
            </div>
          ) : null}

          <footer className="modal__foot">
            <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
              取消
            </button>
            <button type="submit" className="btn btn--primary" disabled={!canSubmit}>
              {submitting ? <Spinner size={14} /> : <IconSend size={14} />}
              {submitting ? '推送中…' : '发送'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
