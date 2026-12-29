import { CircleNotch, WarningCircle } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n/I18nContext';

export function CallbackPage() {
  const { completeCallback } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    completeCallback()
      .then((returnTo) => {
        navigate(returnTo, { replace: true });
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err));
      });
  }, [completeCallback, navigate]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[var(--bg)] px-4">
      <section className="w-full max-w-md rounded-xl border border-[var(--line)] bg-[var(--surface)] p-6 text-center shadow-2xl sm:p-8">
        {error ? (
          <>
            <WarningCircle
              size={36}
              weight="fill"
              className="mx-auto text-[var(--danger)]"
              aria-hidden="true"
            />
            <h1 className="mt-3 text-lg font-semibold text-[var(--text)]">{t.callbackErrorTitle}</h1>
            <p className="mt-2 break-words text-sm text-[var(--text-muted)]">{error}</p>
            <Link
              to="/login"
              className="transition-ui mt-6 inline-flex h-11 items-center justify-center rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
            >
              {t.backToLogin}
            </Link>
          </>
        ) : (
          <>
            <CircleNotch
              size={32}
              className="mx-auto animate-spin text-[var(--accent-strong)]"
              aria-hidden="true"
            />
            <h1 className="mt-3 text-lg font-semibold text-[var(--text)]">{t.callbackTitle}</h1>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">{t.callbackSubtitle}</p>
          </>
        )}
      </section>
    </main>
  );
}
