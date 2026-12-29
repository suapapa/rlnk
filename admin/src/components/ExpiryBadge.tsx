import { Clock, Infinity as InfinityIcon, Warning } from '@phosphor-icons/react';
import { useI18n } from '../i18n/I18nContext';
import { formatDateTime, formatRelativeTime, getExpiryState } from '../utils/format';

export function ExpiryBadge({ expiresAt }: { expiresAt?: string }) {
  const { locale, t } = useI18n();
  const state = getExpiryState(expiresAt);

  if (state === 'permanent') {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--line)] bg-[var(--surface-elevated)] px-2 py-0.5 text-xs font-medium text-[var(--text-muted)]">
        <InfinityIcon size={13} aria-hidden="true" />
        {t.permanent}
      </span>
    );
  }

  if (state === 'expired') {
    return (
      <span
        title={formatDateTime(expiresAt, locale)}
        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-2 py-0.5 text-xs font-medium text-[var(--danger)]"
      >
        <Warning size={13} weight="fill" aria-hidden="true" />
        {t.expired}
      </span>
    );
  }

  if (state === 'expiring-soon') {
    return (
      <span
        title={formatDateTime(expiresAt, locale)}
        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-2 py-0.5 text-xs font-medium text-[var(--amber)]"
      >
        <Clock size={13} weight="fill" aria-hidden="true" />
        {formatRelativeTime(expiresAt, locale)}
      </span>
    );
  }

  return (
    <span
      title={formatDateTime(expiresAt, locale)}
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--cyan)]/35 bg-[var(--cyan-soft)] px-2 py-0.5 text-xs font-medium text-[var(--cyan)]"
    >
      <Clock size={13} aria-hidden="true" />
      {formatRelativeTime(expiresAt, locale)}
    </span>
  );
}
