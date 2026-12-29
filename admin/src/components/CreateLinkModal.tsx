import { Check, Copy, LinkSimple, X } from '@phosphor-icons/react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import { useToast } from '../contexts/ToastContext';
import { useI18n } from '../i18n/I18nContext';
import type { CreateLinkPayload, CreateLinkResult } from '../types';
import { copyToClipboard, isValidHttpUrl, isValidTtl } from '../utils/format';

interface CreateLinkModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (payload: CreateLinkPayload) => Promise<CreateLinkResult>;
}

interface FieldErrors {
  url?: string;
  ttl?: string;
  server?: string;
}

const TTL_PRESETS = ['', '10m', '1h', '24h', '7d', '30d'] as const;

export function CreateLinkModal({ open, onClose, onCreate }: CreateLinkModalProps) {
  const { t } = useI18n();
  const { notify } = useToast();
  const [url, setUrl] = useState('');
  const [ttl, setTtl] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<CreateLinkResult | null>(null);
  const [copiedCreated, setCopiedCreated] = useState(false);

  const urlInputRef = useRef<HTMLInputElement>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.setTimeout(() => urlInputRef.current?.focus(), 0);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, submitting]);

  if (!open) return null;

  const hasErrors = Boolean(errors.url || errors.ttl || errors.server);

  const handleClose = () => {
    if (submitting) return;
    setErrors({});
    setCreated(null);
    setCopiedCreated(false);
    setUrl('');
    setTtl('');
    onClose();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: FieldErrors = {};

    const trimmedUrl = url.trim();
    const trimmedTtl = ttl.trim();

    if (!trimmedUrl) {
      nextErrors.url = t.errorUrlRequired;
    } else if (!isValidHttpUrl(trimmedUrl)) {
      nextErrors.url = t.errorUrlInvalid;
    }

    if (trimmedTtl && !isValidTtl(trimmedTtl)) {
      nextErrors.ttl = t.errorTtlInvalid;
    }

    if (nextErrors.url || nextErrors.ttl) {
      setErrors(nextErrors);
      setCreated(null);
      window.setTimeout(() => errorSummaryRef.current?.focus(), 0);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const result = await onCreate({
        url: trimmedUrl,
        ttl: trimmedTtl || undefined,
      });
      setCreated(result);
      setCopiedCreated(false);
      notify(`${t.createdNotice}: ${result.short_url}`, 'success');
    } catch (error) {
      const message = error instanceof ApiError ? error.message : String(error);
      setErrors({ server: message });
      window.setTimeout(() => errorSummaryRef.current?.focus(), 0);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCreated = async () => {
    if (!created) return;
    const ok = await copyToClipboard(created.short_url);
    if (ok) {
      setCopiedCreated(true);
      notify(t.copied, 'success');
      window.setTimeout(() => setCopiedCreated(false), 2000);
    } else {
      notify(t.copyFailed, 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop)] p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-link-title"
        aria-describedby="create-link-desc"
        className="w-full max-w-lg rounded-xl border border-[var(--line)] bg-[var(--surface)] p-5 shadow-2xl sm:p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--accent-soft)] text-[var(--accent-strong)]"
              aria-hidden="true"
            >
              <LinkSimple size={18} weight="bold" />
            </span>
            <div>
              <h2 id="create-link-title" className="text-lg font-semibold leading-tight text-[var(--text)]">
                {t.createTitle}
              </h2>
              <p id="create-link-desc" className="mt-0.5 text-sm text-[var(--text-muted)]">
                {t.createDesc}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t.close}
            className="transition-ui flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {created ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-[var(--accent)]/50 bg-[var(--accent-soft)] p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--accent-strong)]">
                {t.createdNotice}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <code className="min-w-0 flex-1 truncate rounded-md border border-[var(--line)] bg-[var(--code-bg)] px-3 py-2 text-sm text-[var(--code-fg)]">
                  {created.short_url}
                </code>
                <button
                  type="button"
                  onClick={handleCopyCreated}
                  className="transition-ui inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-sm font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
                >
                  {copiedCreated ? (
                    <>
                      <Check size={16} weight="bold" aria-hidden="true" />
                      {t.copied}
                    </>
                  ) : (
                    <>
                      <Copy size={16} aria-hidden="true" />
                      {t.copyShortUrl}
                    </>
                  )}
                </button>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCreated(null);
                  setUrl('');
                  setTtl('');
                  window.setTimeout(() => urlInputRef.current?.focus(), 0);
                }}
                className="transition-ui h-10 rounded-lg border border-[var(--line)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
              >
                {t.newLink}
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="transition-ui h-10 rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
              >
                {t.close}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {hasErrors && (
              <div
                ref={errorSummaryRef}
                role="alert"
                tabIndex={-1}
                aria-labelledby="create-error-summary-title"
                className="rounded-lg border border-[var(--danger)]/50 bg-[var(--danger-bg)] p-3.5 text-sm text-[var(--danger)]"
              >
                <p id="create-error-summary-title" className="font-semibold">
                  {t.errorSummaryTitle}
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  {errors.url && (
                    <li>
                      <a href="#link-url-input" className="underline">
                        {errors.url}
                      </a>
                    </li>
                  )}
                  {errors.ttl && (
                    <li>
                      <a href="#link-ttl-input" className="underline">
                        {errors.ttl}
                      </a>
                    </li>
                  )}
                  {errors.server && <li>{errors.server}</li>}
                </ul>
              </div>
            )}

            <div>
              <label htmlFor="link-url-input" className="mb-1.5 block text-sm font-medium text-[var(--text)]">
                {t.urlLabel}
              </label>
              <input
                ref={urlInputRef}
                id="link-url-input"
                name="url"
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder={t.urlPlaceholder}
                aria-invalid={Boolean(errors.url)}
                aria-describedby={errors.url ? 'link-url-error' : undefined}
                className={`h-11 w-full rounded-lg border bg-[var(--bg-soft)] px-3.5 text-sm text-[var(--text)] placeholder:text-[var(--text-soft)] ${
                  errors.url ? 'border-[var(--danger)]' : 'border-[var(--line)]'
                }`}
              />
              {errors.url && (
                <p id="link-url-error" className="mt-1.5 text-xs text-[var(--danger)]">
                  {errors.url}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="link-ttl-input" className="mb-1.5 block text-sm font-medium text-[var(--text)]">
                {t.ttlLabel}
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {TTL_PRESETS.map((preset) => {
                  const active = ttl.trim() === preset;
                  return (
                    <button
                      key={preset || 'none'}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTtl(preset)}
                      className={`transition-ui h-8 rounded-md border px-2.5 text-xs font-medium ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]'
                          : 'border-[var(--line)] bg-[var(--surface-elevated)] text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
                      }`}
                    >
                      {preset || t.ttlPresetNone}
                    </button>
                  );
                })}
              </div>
              <input
                id="link-ttl-input"
                name="ttl"
                type="text"
                value={ttl}
                onChange={(event) => setTtl(event.target.value)}
                placeholder={t.ttlPlaceholder}
                aria-invalid={Boolean(errors.ttl)}
                aria-describedby={errors.ttl ? 'link-ttl-error link-ttl-helper' : 'link-ttl-helper'}
                className={`h-11 w-full rounded-lg border bg-[var(--bg-soft)] px-3.5 font-mono text-sm text-[var(--text)] placeholder:font-sans placeholder:text-[var(--text-soft)] ${
                  errors.ttl ? 'border-[var(--danger)]' : 'border-[var(--line)]'
                }`}
              />
              <p id="link-ttl-helper" className="mt-1.5 text-xs text-[var(--text-muted)]">
                {t.ttlHelper}
              </p>
              {errors.ttl && (
                <p id="link-ttl-error" className="mt-1 text-xs text-[var(--danger)]">
                  {errors.ttl}
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="transition-ui h-10 rounded-lg border border-[var(--line)] bg-[var(--surface-elevated)] px-4 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="transition-ui h-10 rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-on)] hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                {submitting ? t.creating : t.create}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
