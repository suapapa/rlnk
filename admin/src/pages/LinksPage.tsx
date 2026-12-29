import {
  ArrowsClockwise,
  CaretLeft,
  CaretRight,
  CheckCircle,
  MagnifyingGlass,
  Plus,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  createShortLink,
  deleteShortLink,
  fetchLinkStats,
  fetchReadyz,
} from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { CreateLinkModal } from '../components/CreateLinkModal';
import { DeleteConfirmDialog } from '../components/DeleteConfirmDialog';
import { LinkDetailDrawer } from '../components/LinkDetailDrawer';
import { LinksTable } from '../components/LinksTable';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n/I18nContext';
import type { CreateLinkPayload, LinkStatsItem, ReadyStatus } from '../types';
import { formatNumber } from '../utils/format';

type ExpiryFilter = 'all' | 'permanent' | 'expiring';
type SortOption = 'newest' | 'hits' | 'expiry';

export function LinksPage() {
  const { accessToken, login, markForbidden } = useAuth();
  const { locale, t } = useI18n();
  const { notify } = useToast();

  const [items, setItems] = useState<LinkStatsItem[]>([]);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(50);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ status?: number; message: string } | null>(null);
  const [readyStatus, setReadyStatus] = useState<ReadyStatus | null>(null);

  const [query, setQuery] = useState('');
  const [expiryFilter, setExpiryFilter] = useState<ExpiryFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const [createOpen, setCreateOpen] = useState(false);
  const [inspectedItem, setInspectedItem] = useState<LinkStatsItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LinkStatsItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadLinks = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [stats, ready] = await Promise.all([
        fetchLinkStats(accessToken, limit, offset),
        fetchReadyz().catch(() => null),
      ]);
      setItems(stats.items);
      setTotal(stats.total);
      setReadyStatus(ready);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 403) {
          markForbidden();
          return;
        }
        setLoadError({ status: error.status, message: error.message });
      } else {
        setLoadError({ message: error instanceof Error ? error.message : String(error) });
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, limit, offset, markForbidden]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (inInput || event.metaKey || event.ctrlKey || event.altKey) return;
      if (createOpen || deleteTarget || inspectedItem) return;

      if (event.key === '/') {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (event.key === 'n' || event.key === 'N') {
        event.preventDefault();
        setCreateOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [createOpen, deleteTarget, inspectedItem]);

  const filteredItems = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = items.filter((item) => {
      if (expiryFilter === 'permanent' && item.expires_at) return false;
      if (expiryFilter === 'expiring' && !item.expires_at) return false;
      if (!needle) return true;
      return (
        item.hash.toLowerCase().includes(needle) ||
        item.original_url.toLowerCase().includes(needle) ||
        item.short_url.toLowerCase().includes(needle)
      );
    });

    if (sortBy === 'hits') {
      return [...list].sort((a, b) => b.access_count - a.access_count);
    }
    if (sortBy === 'expiry') {
      return [...list].sort((a, b) => {
        if (!a.expires_at && !b.expires_at) return 0;
        if (!a.expires_at) return 1;
        if (!b.expires_at) return -1;
        return new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime();
      });
    }
    return list;
  }, [items, query, expiryFilter, sortBy]);

  const pageHits = useMemo(
    () => items.reduce((sum, item) => sum + item.access_count, 0),
    [items],
  );
  const expiringCount = useMemo(
    () => items.filter((item) => Boolean(item.expires_at)).length,
    [items],
  );

  const hasActiveFilters = query.trim().length > 0 || expiryFilter !== 'all';

  const handleCreate = async (payload: CreateLinkPayload) => {
    if (!accessToken) {
      throw new ApiError(401, 'unauthorized', t.sessionExpired);
    }
    const result = await createShortLink(accessToken, payload);
    setOffset(0);
    await loadLinks();
    return result;
  };

  const handleConfirmDelete = async (target: LinkStatsItem) => {
    if (!accessToken) return;
    setDeleting(true);
    try {
      await deleteShortLink(accessToken, target.hash);
      setDeleteTarget(null);
      setInspectedItem((prev) => (prev?.hash === target.hash ? null : prev));
      notify(t.deletedToast, 'success');
      if (items.length === 1 && offset > 0) {
        setOffset(Math.max(0, offset - limit));
      } else {
        await loadLinks();
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        markForbidden();
        return;
      }
      notify(error instanceof Error ? error.message : String(error), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + items.length, total);
  const canPrev = offset > 0;
  const canNext = offset + limit < total;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold tracking-tight text-[var(--text)]">{t.navLinks}</h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadLinks}
            disabled={loading}
            className="transition-ui inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-60"
          >
            <ArrowsClockwise
              size={16}
              className={loading ? 'animate-spin' : undefined}
              aria-hidden="true"
            />
            <span className="hidden sm:inline">{t.refresh}</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="transition-ui inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
          >
            <Plus size={17} weight="bold" aria-hidden="true" />
            {t.newLink}
          </button>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
          <p className="text-xs font-medium text-[var(--text-soft)]">{t.kpiTotalLinks}</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text)]">
            {formatNumber(total, locale)}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
          <p className="text-xs font-medium text-[var(--text-soft)]">{t.kpiPageHits}</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--accent-strong)]">
            {formatNumber(pageHits, locale)}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
          <p className="text-xs font-medium text-[var(--text-soft)]">{t.kpiExpiringLinks}</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--cyan)]">
            {formatNumber(expiringCount, locale)}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
          <p className="text-xs font-medium text-[var(--text-soft)]">{t.kpiSystemStatus}</p>
          <div className="mt-2">
            {readyStatus?.status === 'ready' ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-strong)]">
                <CheckCircle size={17} weight="fill" aria-hidden="true" />
                {t.apiStatusReady}
              </span>
            ) : readyStatus ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--amber)]">
                <WarningCircle size={17} weight="fill" aria-hidden="true" />
                {t.apiStatusDegraded}
              </span>
            ) : (
              <span className="text-sm text-[var(--text-muted)]">—</span>
            )}
          </div>
        </div>
      </section>

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/50 bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger)]"
        >
          <div>
            <p className="font-semibold">
              {loadError.status === 401 ? t.sessionExpired : t.loadErrorTitle}
            </p>
            <p className="mt-0.5 opacity-90">{loadError.message}</p>
          </div>
          {loadError.status === 401 ? (
            <button
              type="button"
              onClick={() => login('/')}
              className="transition-ui h-9 rounded-lg bg-[var(--danger-solid)] px-3.5 text-xs font-semibold text-[var(--danger-on)]"
            >
              {t.reauthenticate}
            </button>
          ) : (
            <button
              type="button"
              onClick={loadLinks}
              className="transition-ui h-9 rounded-lg border border-[var(--danger)]/50 bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--text)]"
            >
              {t.retry}
            </button>
          )}
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)]">
        <div className="flex flex-col gap-3 border-b border-[var(--line)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <MagnifyingGlass
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--text-soft)]"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchPlaceholder}
              className="h-10 w-full rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] pr-9 pl-9 text-sm text-[var(--text)] placeholder:text-[var(--text-soft)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t.clearSearch}
                className="transition-ui absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] p-0.5">
              {(
                [
                  { id: 'all', label: t.filterAll },
                  { id: 'permanent', label: t.filterPermanent },
                  { id: 'expiring', label: t.filterExpiring },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={expiryFilter === option.id}
                  onClick={() => setExpiryFilter(option.id)}
                  className={`transition-ui h-8 rounded-md px-2.5 text-xs font-medium ${
                    expiryFilter === option.id
                      ? 'bg-[var(--surface-elevated)] text-[var(--accent-strong)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as SortOption)}
              aria-label="Sort links"
              className="h-9 rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] px-2.5 text-xs font-medium text-[var(--text)]"
            >
              <option value="newest">{t.sortNewest}</option>
              <option value="hits">{t.sortHits}</option>
              <option value="expiry">{t.sortExpiry}</option>
            </select>
          </div>
        </div>

        <LinksTable
          items={filteredItems}
          loading={loading}
          hasActiveFilters={hasActiveFilters}
          onResetFilters={() => {
            setQuery('');
            setExpiryFilter('all');
          }}
          onOpenCreate={() => setCreateOpen(true)}
          onInspect={setInspectedItem}
          onRequestDelete={setDeleteTarget}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] bg-[var(--bg-soft)] px-4 py-3 text-xs text-[var(--text-muted)]">
          <div className="flex items-center gap-2">
            <label htmlFor="page-limit-select">{t.rowsPerPage}</label>
            <select
              id="page-limit-select"
              value={limit}
              onChange={(event) => {
                setLimit(Number(event.target.value));
                setOffset(0);
              }}
              className="h-8 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 font-mono text-xs text-[var(--text)]"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono tabular-nums">{t.showingRange(rangeStart, rangeEnd, total)}</span>
            <div className="inline-flex gap-1">
              <button
                type="button"
                disabled={!canPrev || loading}
                onClick={() => setOffset(Math.max(0, offset - limit))}
                aria-label={t.prevPage}
                className="transition-ui inline-flex h-8 items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
              >
                <CaretLeft size={14} aria-hidden="true" />
                {t.prevPage}
              </button>
              <button
                type="button"
                disabled={!canNext || loading}
                onClick={() => setOffset(offset + limit)}
                aria-label={t.nextPage}
                className="transition-ui inline-flex h-8 items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
              >
                {t.nextPage}
                <CaretRight size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      <CreateLinkModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={handleCreate}
      />

      <LinkDetailDrawer
        item={inspectedItem}
        onClose={() => setInspectedItem(null)}
        onRequestDelete={(item) => setDeleteTarget(item)}
      />

      <DeleteConfirmDialog
        item={deleteTarget}
        deleting={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
