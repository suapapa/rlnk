import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { User } from 'oidc-client-ts';
import { runtimeConfig } from '../config';
import { decodeJwtClaims, extractRoles, getUserManager } from './oidc';

export interface AuthUserProfile {
  sub: string;
  username: string;
  email?: string;
  roles: string[];
}

interface AuthContextValue {
  isLoading: boolean;
  isAuthenticated: boolean;
  accessToken: string | null;
  profile: AuthUserProfile | null;
  hasRequiredRole: boolean;
  authError: string | null;
  login: (returnTo?: string) => Promise<void>;
  logout: () => Promise<void>;
  completeCallback: () => Promise<string>;
  clearError: () => void;
  markForbidden: () => void;
  forbiddenOverride: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toProfile(user: User | null): AuthUserProfile | null {
  if (!user || user.expired) return null;
  const claims = decodeJwtClaims(user.access_token);
  const roles = extractRoles(claims);
  return {
    sub: claims?.sub ?? user.profile.sub ?? '',
    username:
      claims?.preferred_username ??
      user.profile.preferred_username ??
      claims?.name ??
      claims?.email ??
      'admin',
    email: claims?.email ?? user.profile.email,
    roles,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [forbiddenOverride, setForbiddenOverride] = useState(false);

  useEffect(() => {
    const manager = getUserManager();
    let mounted = true;

    manager
      .getUser()
      .then((loaded) => {
        if (!mounted) return;
        if (loaded && !loaded.expired) {
          setUser(loaded);
        }
      })
      .catch((error: unknown) => {
        if (!mounted) return;
        setAuthError(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    const onUserLoaded = (loaded: User) => {
      if (!mounted) return;
      setUser(loaded);
      setForbiddenOverride(false);
      setAuthError(null);
    };
    const onUserUnloaded = () => {
      if (!mounted) return;
      setUser(null);
    };
    const onTokenExpired = () => {
      if (!mounted) return;
      setUser(null);
    };

    manager.events.addUserLoaded(onUserLoaded);
    manager.events.addUserUnloaded(onUserUnloaded);
    manager.events.addAccessTokenExpired(onTokenExpired);

    return () => {
      mounted = false;
      manager.events.removeUserLoaded(onUserLoaded);
      manager.events.removeUserUnloaded(onUserUnloaded);
      manager.events.removeAccessTokenExpired(onTokenExpired);
    };
  }, []);

  const login = useCallback(async (returnTo = '/') => {
    setAuthError(null);
    try {
      await getUserManager().signinRedirect({ state: { returnTo } });
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : String(error));
    }
  }, []);

  const logout = useCallback(async () => {
    setForbiddenOverride(false);
    try {
      await getUserManager().signoutRedirect();
    } catch {
      await getUserManager().removeUser();
      setUser(null);
    }
  }, []);

  const completeCallback = useCallback(async (): Promise<string> => {
    const loaded = await getUserManager().signinRedirectCallback();
    setUser(loaded);
    setForbiddenOverride(false);
    setAuthError(null);
    const state = loaded.state as { returnTo?: string } | undefined;
    return state?.returnTo && state.returnTo.startsWith('/') ? state.returnTo : '/';
  }, []);

  const clearError = useCallback(() => setAuthError(null), []);
  const markForbidden = useCallback(() => setForbiddenOverride(true), []);

  const profile = useMemo(() => toProfile(user), [user]);
  const accessToken = user && !user.expired ? user.access_token : null;
  const hasRequiredRole = useMemo(() => {
    if (!profile) return false;
    if (!runtimeConfig.requiredRole) return true;
    return profile.roles.includes(runtimeConfig.requiredRole);
  }, [profile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      isLoading,
      isAuthenticated: Boolean(accessToken),
      accessToken,
      profile,
      hasRequiredRole: hasRequiredRole && !forbiddenOverride,
      authError,
      login,
      logout,
      completeCallback,
      clearError,
      markForbidden,
      forbiddenOverride,
    }),
    [
      isLoading,
      accessToken,
      profile,
      hasRequiredRole,
      forbiddenOverride,
      authError,
      login,
      logout,
      completeCallback,
      clearError,
      markForbidden,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
