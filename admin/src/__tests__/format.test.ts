import { describe, expect, it } from 'vitest';
import { getExpiryState, isValidHttpUrl, isValidTtl, splitUrlDisplay } from '../utils/format';

describe('format helpers', () => {
  it('validates http and https URLs only', () => {
    expect(isValidHttpUrl('https://example.com/path?a=1')).toBe(true);
    expect(isValidHttpUrl('http://localhost:8080')).toBe(true);
    expect(isValidHttpUrl('ftp://example.com')).toBe(false);
    expect(isValidHttpUrl('not-a-url')).toBe(false);
  });

  it('validates TTL duration strings', () => {
    expect(isValidTtl('')).toBe(true);
    expect(isValidTtl('10m')).toBe(true);
    expect(isValidTtl('24h')).toBe(true);
    expect(isValidTtl('7d')).toBe(true);
    expect(isValidTtl('1h 30m')).toBe(true);
    expect(isValidTtl('0s')).toBe(false);
    expect(isValidTtl('abc')).toBe(false);
  });

  it('computes expiry states accurately', () => {
    const now = Date.parse('2026-12-29T00:00:00Z');
    expect(getExpiryState(undefined, now)).toBe('permanent');
    expect(getExpiryState('2026-12-28T23:59:00Z', now)).toBe('expired');
    expect(getExpiryState('2026-12-29T12:00:00Z', now)).toBe('expiring-soon');
    expect(getExpiryState('2027-01-05T00:00:00Z', now)).toBe('active');
  });

  it('splits URL into host and path', () => {
    expect(splitUrlDisplay('https://example.com/docs?q=1')).toEqual({
      host: 'example.com',
      path: '/docs?q=1',
    });
    expect(splitUrlDisplay('https://example.com/')).toEqual({
      host: 'example.com',
      path: '',
    });
  });
});
