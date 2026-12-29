import { ArrowsClockwise, CheckCircle, Database, Pulse, XCircle } from '@phosphor-icons/react';
import { useCallback, useEffect, useState } from 'react';
import { fetchHealthz, fetchMetrics, fetchReadyz } from '../api/client';
import { useI18n } from '../i18n/I18nContext';
import type { HealthStatus, ParsedMetrics, ReadyStatus } from '../types';
import { formatNumber } from '../utils/format';

export function SystemPage() {
  const { locale, t } = useI18n();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [ready, setReady] = useState<ReadyStatus | null>(null);
  const [metrics, setMetrics] = useState<ParsedMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [h, r, m] = await Promise.all([fetchHealthz(), fetchReadyz(), fetchMetrics()]);
      setHealth(h);
      setReady(r);
      setMetrics(m);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(refresh, 10_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, refresh]);

  const hitRatePct = metrics?.cacheHitRate ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text)]">{t.systemTitle}</h1>
          <p className="mt-0.5 text-sm text-[var(--text-muted)]">{t.systemSubtitle}</p>
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(event) => setAutoRefresh(event.target.checked)}
              className="h-4 w-4 rounded border-[var(--line)] accent-[var(--accent)]"
            />
            {t.autoRefresh}
          </label>
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="transition-ui inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-60"
          >
            <ArrowsClockwise
              size={16}
              className={loading ? 'animate-spin' : undefined}
              aria-hidden="true"
            />
            {t.refresh}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/50 bg-[var(--danger-bg)] p-4 text-sm text-[var(--danger)]"
        >
          <p className="font-semibold">{t.loadErrorTitle}</p>
          <p className="mt-0.5 opacity-90">{error}</p>
        </div>
      )}

      <section className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-soft)]">
            <Pulse size={15} aria-hidden="true" />
            {t.healthzLabel}
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            {health?.status === 'ok' ? (
              <CheckCircle size={20} weight="fill" className="text-[var(--accent-strong)]" aria-hidden="true" />
            ) : (
              <XCircle size={20} weight="fill" className="text-[var(--danger)]" aria-hidden="true" />
            )}
            <span className="font-mono text-lg font-semibold uppercase text-[var(--text)]">
              {health?.status ?? '—'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-soft)]">
            <Pulse size={15} aria-hidden="true" />
            {t.readyzLabel}
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            {ready?.status === 'ready' ? (
              <CheckCircle size={20} weight="fill" className="text-[var(--accent-strong)]" aria-hidden="true" />
            ) : (
              <XCircle size={20} weight="fill" className="text-[var(--danger)]" aria-hidden="true" />
            )}
            <span className="font-mono text-lg font-semibold uppercase text-[var(--text)]">
              {ready?.status ?? '—'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-soft)]">
            <Database size={15} aria-hidden="true" />
            {t.databaseLabel}
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            {ready?.database === 'connected' ? (
              <CheckCircle size={20} weight="fill" className="text-[var(--accent-strong)]" aria-hidden="true" />
            ) : (
              <XCircle size={20} weight="fill" className="text-[var(--danger)]" aria-hidden="true" />
            )}
            <span className="font-mono text-lg font-semibold uppercase text-[var(--text)]">
              {ready?.database ?? '—'}
            </span>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-soft)]">{t.metricRequests}</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text)]">
            {metrics ? formatNumber(metrics.httpRequestsTotal, locale) : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-soft)]">{t.metricRedirects}</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--cyan)]">
            {metrics ? formatNumber(metrics.redirectsTotal, locale) : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-soft)]">{t.metricCreated}</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--accent-strong)]">
            {metrics ? formatNumber(metrics.linksCreatedTotal, locale) : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <p className="text-xs font-medium text-[var(--text-soft)]">{t.metricDeleted}</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--amber)]">
            {metrics ? formatNumber(metrics.linksDeletedTotal, locale) : '—'}
          </p>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--text)]">{t.metricCacheHitRate}</h2>
          <span className="font-mono text-xl font-bold tabular-nums text-[var(--accent-strong)]">
            {metrics?.cacheHitRate != null ? `${metrics.cacheHitRate.toFixed(1)}%` : t.metricNoLookups}
          </span>
        </div>
        <div
          className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-soft)]"
          role="progressbar"
          aria-valuenow={Math.round(hitRatePct)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t.metricCacheHitRate}
        >
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(0, hitRatePct))}%` }}
          />
        </div>
        <div className="mt-2.5 flex items-center gap-6 text-xs text-[var(--text-muted)]">
          <span className="font-mono tabular-nums">
            {t.metricCacheHits}: <strong className="text-[var(--text)]">{metrics ? formatNumber(metrics.cacheHitsTotal, locale) : '—'}</strong>
          </span>
          <span className="font-mono tabular-nums">
            {t.metricCacheMisses}: <strong className="text-[var(--text)]">{metrics ? formatNumber(metrics.cacheMissesTotal, locale) : '—'}</strong>
          </span>
        </div>
      </section>

      {metrics?.raw && (
        <details className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <summary className="cursor-pointer text-sm font-medium text-[var(--text)]">
            {t.rawMetricsToggle}
          </summary>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-[var(--line-soft)] bg-[var(--code-bg)] p-3.5 text-xs leading-relaxed text-[var(--code-fg)]">
            <code>{metrics.raw}</code>
          </pre>
        </details>
      )}
    </div>
  );
}
