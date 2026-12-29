import type { ParsedMetrics } from '../types';

const METRIC_LINE_RE = /^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{[^}]*\})?\s+([0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)$/;

export function parsePrometheusMetrics(raw: string): ParsedMetrics {
  const values = new Map<string, number>();

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const match = METRIC_LINE_RE.exec(trimmed);
    if (!match) {
      continue;
    }
    const [, name, numeric] = match;
    const parsed = Number(numeric);
    if (Number.isFinite(parsed)) {
      values.set(name, (values.get(name) ?? 0) + parsed);
    }
  }

  const cacheHitsTotal = values.get('rlnk_cache_hits_total') ?? 0;
  const cacheMissesTotal = values.get('rlnk_cache_misses_total') ?? 0;
  const cacheLookups = cacheHitsTotal + cacheMissesTotal;
  const cacheHitRate = cacheLookups > 0 ? (cacheHitsTotal / cacheLookups) * 100 : null;

  return {
    httpRequestsTotal: values.get('rlnk_http_requests_total') ?? 0,
    redirectsTotal: values.get('rlnk_redirects_total') ?? 0,
    linksCreatedTotal: values.get('rlnk_links_created_total') ?? 0,
    linksDeletedTotal: values.get('rlnk_links_deleted_total') ?? 0,
    cacheHitsTotal,
    cacheMissesTotal,
    cacheHitRate,
    raw,
  };
}
