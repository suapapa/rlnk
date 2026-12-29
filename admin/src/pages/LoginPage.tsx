import { CheckCircle, SignIn, WarningCircle, XCircle } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { fetchReadyz } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { BrandMark } from '../components/BrandMark';
import { runtimeConfig } from '../config';
import { useI18n } from '../i18n/I18nContext';

type ProbeState = 'checking' | 'ready' | 'degraded' | 'offline';

export function LoginPage() {
  const { login, authError, clearError } = useAuth();
  const { t, locale, setLocale } = useI18n();
  const [probe, setProbe] = useState<ProbeState>('checking');
  const [redirecting, setRedirecting] = useState(false);

  useEffect(() => {
    let active = true;
    fetchReadyz()
      .then((res) => {
        if (!active) return;
        setProbe(res.status === 'ready' ? 'ready' : 'degraded');
      })
      .catch(() => {
        if (!active) return;
        setProbe('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async () => {
    clearError();
    setRedirecting(true);
    await login('/');
    setRedirecting(false);
  };

  const probeBadge = (() => {
    if (probe === 'ready') {
      return {
        label: t.apiStatusReady,
        className: 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-strong)]',
        icon: CheckCircle,
      };
    }
    if (probe === 'degraded') {
      return {
        label: t.apiStatusDegraded,
        className: 'border-[var(--amber)]/40 bg-[var(--amber-soft)] text-[var(--amber)]',
        icon: WarningCircle,
      };
    }
    if (probe === 'offline') {
      return {
        label: t.apiStatusOffline,
        className: 'border-[var(--danger)]/40 bg-[var(--danger-bg)] text-[var(--danger)]',
        icon: XCircle,
      };
    }
    return {
      label: t.apiStatusChecking,
      className: 'border-[var(--line)] bg-[var(--surface-elevated)] text-[var(--text-muted)]',
      icon: WarningCircle,
    };
  })();

  const ProbeIcon = probeBadge.icon;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg)] px-4 py-10">
      <div className="mb-4 flex w-full max-w-md justify-end">
        <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5">
          {(['ko', 'en'] as const).map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={locale === code}
              onClick={() => setLocale(code)}
              className={`transition-ui h-8 rounded-md px-2.5 font-mono text-xs font-medium uppercase ${
                locale === code
                  ? 'bg-[var(--surface-elevated)] text-[var(--accent-strong)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {code}
            </button>
          ))}
        </div>
      </div>

      <section className="w-full max-w-md rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-2xl sm:p-8">
        <div className="flex items-center gap-3">
          <BrandMark size={40} />
          <div>
            <h1 className="font-mono text-xl font-bold tracking-tight text-[var(--text)]">
              {t.appTitle}
            </h1>
            <span
              className={`mt-1 inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${probeBadge.className}`}
            >
              <ProbeIcon size={13} weight="fill" aria-hidden="true" />
              {probeBadge.label}
            </span>
          </div>
        </div>

        <p className="mt-5 text-sm leading-relaxed text-[var(--text-muted)]">{t.loginSubtitle}</p>

        {authError && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-[var(--danger)]/50 bg-[var(--danger-bg)] p-3 text-sm text-[var(--danger)]"
          >
            {authError}
          </div>
        )}

        <button
          type="button"
          disabled={redirecting}
          onClick={handleLogin}
          className="transition-ui mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
        >
          <SignIn size={18} weight="bold" aria-hidden="true" />
          {t.signInWithKeycloak}
        </button>

        <dl className="mt-6 grid grid-cols-2 gap-3 rounded-lg border border-[var(--line-soft)] bg-[var(--bg-soft)] p-3 text-xs">
          <div>
            <dt className="text-[var(--text-soft)]">{t.realmLabel}</dt>
            <dd className="mt-0.5 truncate font-mono text-[var(--text)]">{runtimeConfig.keycloakRealm}</dd>
          </div>
          <div>
            <dt className="text-[var(--text-soft)]">{t.clientLabel}</dt>
            <dd className="mt-0.5 truncate font-mono text-[var(--text)]">{runtimeConfig.keycloakClientId}</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
