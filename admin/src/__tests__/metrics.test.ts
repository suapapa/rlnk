import { describe, expect, it } from 'vitest';
import { parsePrometheusMetrics } from '../utils/metrics';

describe('parsePrometheusMetrics', () => {
  it('parses rlnk counters and computes cache hit rate', () => {
    const raw = [
      '# HELP rlnk_http_requests_total Total HTTP requests',
      '# TYPE rlnk_http_requests_total counter',
      'rlnk_http_requests_total 42',
      'rlnk_redirects_total 15',
      'rlnk_links_created_total 5',
      'rlnk_links_deleted_total 1',
      'rlnk_cache_hits_total 9',
      'rlnk_cache_misses_total 3',
    ].join('\n');

    const parsed = parsePrometheusMetrics(raw);
    expect(parsed.httpRequestsTotal).toBe(42);
    expect(parsed.redirectsTotal).toBe(15);
    expect(parsed.linksCreatedTotal).toBe(5);
    expect(parsed.linksDeletedTotal).toBe(1);
    expect(parsed.cacheHitsTotal).toBe(9);
    expect(parsed.cacheMissesTotal).toBe(3);
    expect(parsed.cacheHitRate).toBe(75);
  });

  it('returns null cacheHitRate when there are no lookups', () => {
    const parsed = parsePrometheusMetrics('rlnk_http_requests_total 1\n');
    expect(parsed.cacheHitRate).toBeNull();
  });
});
