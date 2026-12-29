import { CircleNotch } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AppShell } from './components/AppShell';
import { runtimeConfig } from './config';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { I18nProvider } from './i18n/I18nContext';
import { AccessDeniedPage } from './pages/AccessDeniedPage';
import { CallbackPage } from './pages/CallbackPage';
import { LinksPage } from './pages/LinksPage';
import { LoginPage } from './pages/LoginPage';
import { SystemPage } from './pages/SystemPage';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated, hasRequiredRole } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg)]">
        <CircleNotch
          size={28}
          className="animate-spin text-[var(--accent-strong)]"
          aria-label="Loading"
        />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!hasRequiredRole) {
    return <AccessDeniedPage />;
  }

  return <AppShell>{children}</AppShell>;
}

function PublicLoginRoute() {
  const { isLoading, isAuthenticated, hasRequiredRole } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg)]">
        <CircleNotch
          size={28}
          className="animate-spin text-[var(--accent-strong)]"
          aria-label="Loading"
        />
      </div>
    );
  }

  if (isAuthenticated && hasRequiredRole) {
    return <Navigate to="/" replace />;
  }

  return <LoginPage />;
}

export function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter basename={runtimeConfig.basePath.replace(/\/$/, '') || '/'}>
              <Routes>
                <Route path="/login" element={<PublicLoginRoute />} />
                <Route path="/callback" element={<CallbackPage />} />
                <Route
                  path="/"
                  element={
                    <ProtectedRoute>
                      <LinksPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/system"
                  element={
                    <ProtectedRoute>
                      <SystemPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}
