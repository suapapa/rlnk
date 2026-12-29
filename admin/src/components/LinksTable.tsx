import { ArrowSquareOut, Check, Copy, Eye, LinkSimple, Trash } from '@phosphor-icons/react';
import { useState } from 'react';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n/I18nContext';
import type { LinkStatsItem } from '../types';
import {
  copyToClipboard,
  formatNumber,
  formatRelativeTime,
  splitUrlDisplay,
} from '../utils/format';
import { ExpiryBadge } from './ExpiryBadge';

interface LinksTableProps {
  items: LinkStatsItem[];
  loading: boolean;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  onOpenCreate: () => void;
  onInspect: (item: LinkStatsItem) => void;
  onRequestDelete: (item: LinkStatsItem) => void;
}

export function LinksTable({
  items,
  loading,
  hasActiveFilters,
  onResetFilters,
  onOpenCreate,
  onInspect,
  onRequestDelete,
}: LinksTableProps) {
  const { locale, t } = useI18n();
  const { notify } = useToast();
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const handleCopy = async (item: LinkStatsItem) => {
    const ok = await copyToClipboard(item.short_url);
    if (ok) {
      setCopiedHash(item.hash);
      notify(t.copied, 'success');
      window.setTimeout(() => setCopiedHash((prev) => (prev === item.hash ? null : prev)), 1800);
    } else {
      notify(t.copyFailed, 'error');
    }
  };

  if (loading) {
    return (
      <div className="space-y-2 p-4" aria-busy="true">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="h-12 animate-pulse rounded-lg border border-[var(--line-soft)] bg-[var(--surface-elevated)]"
          />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
        <span
          className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface-elevated)] text-[var(--text-muted)]"
          aria-hidden="true"
        >
          <LinkSimple size={24} />
        </span>
        <h3 className="text-base font-semibold text-[var(--text)]">
          {hasActiveFilters ? t.noFilterMatchTitle : t.emptyTitle}
        </h3>
        <p className="mt-1 max-w-sm text-sm text-[var(--text-muted)]">
          {hasActiveFilters ? t.noFilterMatchDesc : t.emptyDesc}
        </p>
        <div className="mt-5">
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={onResetFilters}
              className="transition-ui h-10 rounded-lg border border-[var(--line)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              {t.resetFilters}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenCreate}
              className="transition-ui h-10 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
            >
              {t.newLink}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--line)] bg-[var(--bg-soft)] text-xs font-medium uppercase tracking-wide text-[var(--text-soft)]">
              <th className="px-4 py-3">{t.tableHash}</th>
              <th className="px-4 py-3">{t.tableDestination}</th>
              <th className="px-4 py-3 text-right">{t.tableHits}</th>
              <th className="px-4 py-3">{t.tableExpiry}</th>
              <th className="px-4 py-3">{t.tableLastAccess}</th>
              <th className="px-4 py-3 text-right">{t.tableActions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line-soft)]">
            {items.map((item) => {
              const { host, path } = splitUrlDisplay(item.original_url);
              const isCopied = copiedHash === item.hash;
              return (
                <tr key={item.hash} className="transition-ui hover:bg-[var(--surface-hover)]/60">
                  <td className="whitespace-nowrap px-4 py-3">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onInspect(item)}
                        className="rounded border border-[var(--line)] bg-[var(--code-bg)] px-2 py-0.5 font-mono text-xs font-medium text-[var(--accent-strong)] hover:border-[var(--accent)]"
                      >
                        /{item.hash}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(item)}
                        aria-label={`${t.copyShortUrl} ${item.hash}`}
                        title={t.copyShortUrl}
                        className="transition-ui flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]"
                      >
                        {isCopied ? (
                          <Check size={15} weight="bold" className="text-[var(--accent-strong)]" aria-hidden="true" />
                        ) : (
                          <Copy size={15} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </td>
                  <td className="max-w-xs px-4 py-3 lg:max-w-md">
                    <a
                      href={item.original_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group inline-flex max-w-full items-center gap-1.5 text-[var(--text)] hover:text-[var(--cyan)]"
                      title={item.original_url}
                    >
                      <span className="truncate font-medium">{host}</span>
                      {path && <span className="truncate text-[var(--text-muted)] group-hover:text-[var(--cyan)]">{path}</span>}
                      <ArrowSquareOut size={13} className="shrink-0 opacity-60 group-hover:opacity-100" aria-hidden="true" />
                    </a>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-medium tabular-nums text-[var(--text)]">
                    {formatNumber(item.access_count, locale)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <ExpiryBadge expiresAt={item.expires_at} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--text-muted)]">
                    {formatRelativeTime(item.last_accessed_at, locale)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => onInspect(item)}
                        aria-label={`${t.inspectLink} ${item.hash}`}
                        title={t.inspectLink}
                        className="transition-ui flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]"
                      >
                        <Eye size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestDelete(item)}
                        aria-label={`${t.deleteLink} ${item.hash}`}
                        title={t.deleteLink}
                        className="transition-ui flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                      >
                        <Trash size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-[var(--line-soft)] md:hidden">
        {items.map((item) => {
          const isCopied = copiedHash === item.hash;
          return (
            <li key={item.hash} className="space-y-2.5 p-4">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onInspect(item)}
                  className="rounded border border-[var(--line)] bg-[var(--code-bg)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--accent-strong)]"
                >
                  /{item.hash}
                </button>
                <ExpiryBadge expiresAt={item.expires_at} />
              </div>

              <a
                href={item.original_url}
                target="_blank"
                rel="noopener noreferrer"
                className="block truncate text-sm text-[var(--text)] hover:text-[var(--cyan)]"
              >
                {item.original_url}
              </a>

              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span className="font-mono tabular-nums">
                  {t.tableHits}: <strong className="text-[var(--text)]">{formatNumber(item.access_count, locale)}</strong>
                </span>
                <span>{formatRelativeTime(item.last_accessed_at, locale)}</span>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleCopy(item)}
                  className="transition-ui inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface-elevated)] text-xs font-medium text-[var(--text)]"
                >
                  {isCopied ? (
                    <>
                      <Check size={15} className="text-[var(--accent-strong)]" aria-hidden="true" />
                      {t.copied}
                    </>
                  ) : (
                    <>
                      <Copy size={15} aria-hidden="true" />
                      {t.copyShortUrl}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onInspect(item)}
                  aria-label={`${t.inspectLink} ${item.hash}`}
                  className="transition-ui flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface-elevated)] text-[var(--text)]"
                >
                  <Eye size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onRequestDelete(item)}
                  aria-label={`${t.deleteLink} ${item.hash}`}
                  className="transition-ui flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]"
                >
                  <Trash size={16} aria-hidden="true" />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
