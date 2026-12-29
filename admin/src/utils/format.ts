export type Locale = 'ko' | 'en';

export function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale === 'ko' ? 'ko-KR' : 'en-US').format(value);
}

export function formatDateTime(iso: string | undefined, locale: Locale): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'ko' ? 'ko-KR' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatRelativeTime(iso: string | undefined, locale: Locale, nowMs = Date.now()): string {
  if (!iso) return locale === 'ko' ? '기록 없음' : 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;

  const diffSec = Math.round((date.getTime() - nowMs) / 1000);
  const absSec = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(locale === 'ko' ? 'ko-KR' : 'en-US', {
    numeric: 'auto',
  });

  if (absSec < 60) return rtf.format(diffSec, 'second');
  const diffMin = Math.round(diffSec / 60);
  if (Math.abs(diffMin) < 60) return rtf.format(diffMin, 'minute');
  const diffHour = Math.round(diffMin / 60);
  if (Math.abs(diffHour) < 24) return rtf.format(diffHour, 'hour');
  const diffDay = Math.round(diffHour / 24);
  if (Math.abs(diffDay) < 30) return rtf.format(diffDay, 'day');
  const diffMonth = Math.round(diffDay / 30);
  return rtf.format(diffMonth, 'month');
}

export type ExpiryState = 'permanent' | 'expiring-soon' | 'active' | 'expired';

export function getExpiryState(expiresAt: string | undefined, nowMs = Date.now()): ExpiryState {
  if (!expiresAt) return 'permanent';
  const targetMs = new Date(expiresAt).getTime();
  if (Number.isNaN(targetMs)) return 'active';
  const remainingMs = targetMs - nowMs;
  if (remainingMs <= 0) return 'expired';
  if (remainingMs <= 24 * 60 * 60 * 1000) return 'expiring-soon';
  return 'active';
}

export function splitUrlDisplay(raw: string): { host: string; path: string } {
  try {
    const url = new URL(raw);
    const path = `${url.pathname}${url.search}${url.hash}`;
    return { host: url.host, path: path === '/' ? '' : path };
  } catch {
    return { host: raw, path: '' };
  }
}

const TTL_TOKEN_RE = /^\s*(?:\d+\s*(?:ns|us|µs|ms|s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|week|weeks|M|month|months|y|year|years)\s*)+$/;

export function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.host);
  } catch {
    return false;
  }
}

export function isValidTtl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (!TTL_TOKEN_RE.test(trimmed)) return false;
  const zeroOnly = trimmed.replace(/[a-zA-Zµ\s]/g, '');
  return Number(zeroOnly) > 0;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to textarea fallback
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
