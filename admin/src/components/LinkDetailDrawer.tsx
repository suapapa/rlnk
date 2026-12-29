import { ArrowSquareOut, Check, Copy, Terminal, Trash, X } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n/I18nContext';
import type { LinkStatsItem } from '../types';
import { copyToClipboard, formatDateTime, formatNumber, formatRelativeTime } from '../utils/format';
import { ExpiryBadge } from './ExpiryBadge';

interface LinkDetailDrawerProps {
  item: LinkStatsItem | null;
  onClose: () => void;
  onRequestDelete: (item: LinkStatsItem) => void;
}

export function LinkDetailDrawer({ item, onClose, onRequestDelete }: LinkDetailDrawerProps) {
  const { locale, t } = useI18n();
  const { notify } = useToast();
  const [copiedField, setCopiedField] = useState<'short' | 'curl' | null>(null);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const curlCommand = `curl -i ${item.short_url}`;

  const handleCopy = async (value: string, field: 'short' | 'curl') => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedField(field);
      notify(t.copied, 'success');
      window.setTimeout(() => setCopiedField(null), 1800);
    } else {
      notify(t.copyFailed, 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-[var(--backdrop)]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-drawer-title"
        className="flex h-full w-full max-w-md flex-col border-l border-[var(--line)] bg-[var(--surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] px-5 py-4">
          <div className="min-w-0">
            <h2 id="detail-drawer-title" className="text-base font-semibold text-[var(--text)]">
              {t.detailTitle}
            </h2>
            <p className="mt-0.5 truncate font-mono text-sm text-[var(--accent-strong)]">/{item.hash}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closePanel}
            className="transition-ui flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-soft)]">
              {t.shortUrlLabel}
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md border border-[var(--line)] bg-[var(--code-bg)] px-3 py-2 text-xs text-[var(--code-fg)]">
                {item.short_url}
              </code>
              <button
                type="button"
                onClick={() => handleCopy(item.short_url, 'short')}
                aria-label={t.copyShortUrl}
                className="transition-ui flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--surface-elevated)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
              >
                {copiedField === 'short' ? (
                  <Check size={16} className="text-[var(--accent-strong)]" aria-hidden="true" />
                ) : (
                  <Copy size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-soft)]">
              {t.tableDestination}
            </p>
            <a
              href={item.original_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1.5 inline-flex max-w-full items-start gap-1.5 break-all text-sm text-[var(--cyan)] hover:underline"
            >
              <span>{item.original_url}</span>
              <ArrowSquareOut size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            </a>
          </div>

          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] p-3.5 text-sm">
            <div>
              <dt className="text-xs text-[var(--text-soft)]">{t.hitsLabel}</dt>
              <dd className="mt-1 font-mono text-lg font-semibold tabular-nums text-[var(--text)]">
                {formatNumber(item.access_count, locale)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-soft)]">{t.expiresAtLabel}</dt>
              <dd className="mt-1.5">
                <ExpiryBadge expiresAt={item.expires_at} />
              </dd>
            </div>
            <div className="col-span-2 border-t border-[var(--line-soft)] pt-2.5">
              <dt className="text-xs text-[var(--text-soft)]">{t.createdAtLabel}</dt>
              <dd className="mt-0.5 font-mono text-xs text-[var(--text-muted)]">
                {formatDateTime(item.created_at, locale)}
              </dd>
            </div>
            {item.expires_at && (
              <div className="col-span-2 border-t border-[var(--line-soft)] pt-2.5">
                <dt className="text-xs text-[var(--text-soft)]">{t.expiresAtLabel}</dt>
                <dd className="mt-0.5 font-mono text-xs text-[var(--text-muted)]">
                  {formatDateTime(item.expires_at, locale)}
                </dd>
              </div>
            )}
            <div className="col-span-2 border-t border-[var(--line-soft)] pt-2.5">
              <dt className="text-xs text-[var(--text-soft)]">{t.lastAccessedLabel}</dt>
              <dd className="mt-0.5 text-xs text-[var(--text-muted)]">
                {formatRelativeTime(item.last_accessed_at, locale)}
                {item.last_accessed_at ? ` · ${formatDateTime(item.last_accessed_at, locale)}` : ''}
              </dd>
            </div>
          </dl>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-[var(--text-soft)]">
                <Terminal size={14} aria-hidden="true" />
                {t.curlLabel}
              </span>
              <button
                type="button"
                onClick={() => handleCopy(curlCommand, 'curl')}
                className="transition-ui inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[var(--accent-strong)] hover:bg-[var(--accent-soft)]"
              >
                {copiedField === 'curl' ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                {copiedField === 'curl' ? t.copied : t.copyCurl}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--code-bg)] p-3 text-xs text-[var(--code-fg)]">
              <code>{curlCommand}</code>
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[var(--line)] px-5 py-3.5">
          <button
            type="button"
            onClick={() => onRequestDelete(item)}
            className="transition-ui inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3.5 text-sm font-medium text-[var(--danger)] hover:opacity-90"
          >
            <Trash size={16} aria-hidden="true" />
            {t.deleteConfirm}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="transition-ui h-10 rounded-lg border border-[var(--line)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
          >
            {t.close}
          </button>
        </div>
      </aside>
    </div>
  );
}
