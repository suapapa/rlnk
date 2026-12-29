import { ShieldWarning, SignOut } from '@phosphor-icons/react';
import { useAuth } from '../auth/AuthContext';
import { runtimeConfig } from '../config';
import { useI18n } from '../i18n/I18nContext';

export function AccessDeniedPage() {
  const { profile, logout } = useAuth();
  const { t } = useI18n();

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4">
      <section className="w-full max-w-md rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-2xl sm:p-8">
        <div className="flex items-center gap-3">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]"
            aria-hidden="true"
          >
            <ShieldWarning size={24} weight="fill" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-[var(--text)]">{t.accessDeniedTitle}</h1>
            <p className="text-sm text-[var(--text-muted)]">{t.accessDeniedDesc}</p>
          </div>
        </div>

        <dl className="mt-5 space-y-2.5 rounded-lg border border-[var(--line-soft)] bg-[var(--bg-soft)] p-3.5 text-sm">
          <div>
            <dt className="text-xs text-[var(--text-soft)]">{t.signedInAs}</dt>
            <dd className="mt-0.5 font-mono text-[var(--text)]">{profile?.username ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--text-soft)]">{t.requiredRoleLabel}</dt>
            <dd className="mt-0.5 inline-block rounded border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-2 py-0.5 font-mono text-xs text-[var(--amber)]">
              {runtimeConfig.requiredRole || '—'}
            </dd>
          </div>
        </dl>

        <button
          type="button"
          onClick={logout}
          className="transition-ui mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
        >
          <SignOut size={16} aria-hidden="true" />
          {t.signOut}
        </button>
      </section>
    </main>
  );
}
