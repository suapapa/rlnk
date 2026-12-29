import { Trash, X } from '@phosphor-icons/react';
import { useEffect, useRef } from 'react';
import { useI18n } from '../i18n/I18nContext';
import type { LinkStatsItem } from '../types';

interface DeleteConfirmDialogProps {
  item: LinkStatsItem | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: (item: LinkStatsItem) => void;
}

export function DeleteConfirmDialog({ item, deleting, onCancel, onConfirm }: DeleteConfirmDialogProps) {
  const { t } = useI18n();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!item) return;
    window.setTimeout(() => cancelRef.current?.focus(), 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deleting) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, deleting, onCancel]);

  if (!item) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop)] p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deleting) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
        aria-describedby="delete-dialog-desc"
        className="w-full max-w-md rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl sm:p-6"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]"
              aria-hidden="true"
            >
              <Trash size={18} weight="bold" />
            </span>
            <h2 id="delete-dialog-title" className="text-lg font-semibold text-[var(--text)]">
              {t.deleteTitle}
            </h2>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            aria-label={t.close}
            className="transition-ui flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <p id="delete-dialog-desc" className="text-sm leading-relaxed text-[var(--text-muted)]">
          {t.deleteDesc(item.hash)}
        </p>
        <p className="mt-2 truncate rounded-md border border-[var(--line-soft)] bg-[var(--bg-soft)] px-3 py-2 font-mono text-xs text-[var(--text-muted)]">
          {item.original_url}
        </p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="transition-ui h-10 rounded-lg border border-[var(--line)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => onConfirm(item)}
            className="transition-ui h-10 rounded-lg bg-[var(--danger-solid)] px-4 text-sm font-semibold text-[var(--danger-on)] hover:opacity-90 disabled:opacity-60"
          >
            {deleting ? t.deleting : t.deleteConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}
