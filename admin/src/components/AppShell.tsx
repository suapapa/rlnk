import {
  LinkSimple,
  List,
  Moon,
  Pulse,
  SignOut,
  Sun,
  Desktop,
  X,
} from '@phosphor-icons/react';
import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useTheme, type ThemePreference } from '../contexts/ThemeContext';
import { useI18n } from '../i18n/I18nContext';
import { BrandMark } from './BrandMark';

export function AppShell({ children }: { children: ReactNode }) {
  const { t, locale, setLocale } = useI18n();
  const { theme, setTheme } = useTheme();
  const { profile, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems = [
    { to: '/', label: t.navLinks, icon: LinkSimple, end: true },
    { to: '/system', label: t.navSystem, icon: Pulse, end: false },
  ];

  const themeOptions: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
    { value: 'system', label: t.themeSystem, icon: Desktop },
    { value: 'dark', label: t.themeDark, icon: Moon },
    { value: 'light', label: t.themeLight, icon: Sun },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-[var(--line)] px-4">
        <div className="flex items-center gap-2.5">
          <BrandMark size={28} />
          <span className="font-mono text-sm font-semibold tracking-tight text-[var(--text)]">
            {t.appTitle}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label={t.closeMenu}
          className="transition-ui flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] lg:hidden"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <nav aria-label={t.navLabel} className="flex-1 space-y-1 p-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setDrawerOpen(false)}
              className={({ isActive }) =>
                `transition-ui flex h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium ${
                  isActive
                    ? 'border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-strong)]'
                    : 'border border-transparent text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]'
                }`
              }
            >
              <Icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="space-y-3 border-t border-[var(--line)] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-soft)]">{t.themeLabel}</span>
          <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] p-0.5">
            {themeOptions.map((option) => {
              const Icon = option.icon;
              const active = theme === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setTheme(option.value)}
                  aria-label={`${t.themeLabel}: ${option.label}`}
                  aria-pressed={active}
                  title={option.label}
                  className={`transition-ui flex h-7 w-7 items-center justify-center rounded-md ${
                    active
                      ? 'bg-[var(--surface-elevated)] text-[var(--accent-strong)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                  }`}
                >
                  <Icon size={14} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-soft)]">{t.languageLabel}</span>
          <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] p-0.5">
            {(['ko', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={locale === code}
                onClick={() => setLocale(code)}
                className={`transition-ui h-7 rounded-md px-2 font-mono text-xs font-medium uppercase ${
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

        <div className="rounded-lg border border-[var(--line)] bg-[var(--bg-soft)] p-2.5">
          <p className="truncate text-sm font-medium text-[var(--text)]">{profile?.username ?? 'admin'}</p>
          {profile?.email && (
            <p className="truncate text-xs text-[var(--text-muted)]">{profile.email}</p>
          )}
          <button
            type="button"
            onClick={logout}
            className="transition-ui mt-2.5 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
          >
            <SignOut size={15} aria-hidden="true" />
            {t.signOut}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--text)]">
      <a href="#main-content" className="skip-link">
        {t.skipToContent}
      </a>

      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 border-r border-[var(--line)] bg-[var(--surface)] lg:block">
        {sidebarContent}
      </aside>

      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-[var(--backdrop)] lg:hidden"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDrawerOpen(false);
          }}
        >
          <aside className="h-full w-64 border-r border-[var(--line)] bg-[var(--surface)] shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between border-b border-[var(--line)] bg-[var(--bg)]/95 px-4 backdrop-blur-sm lg:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t.openMenu}
              className="transition-ui flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--text)]"
            >
              <List size={20} aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2">
              <BrandMark size={24} />
              <span className="font-mono text-sm font-semibold">{t.appTitle}</span>
            </div>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
