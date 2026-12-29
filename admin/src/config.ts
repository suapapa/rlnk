export interface RuntimeConfig {
  apiBaseUrl: string;
  keycloakUrl: string;
  keycloakRealm: string;
  keycloakClientId: string;
  requiredRole: string;
  basePath: string;
}

declare global {
  interface Window {
    __RLNK_CONFIG__?: Partial<{
      apiBaseUrl: string;
      keycloakUrl: string;
      keycloakRealm: string;
      keycloakClientId: string;
      requiredRole: string;
    }>;
  }
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function normalizeBasePath(value: string): string {
  const withLeading = value.startsWith('/') ? value : `/${value}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export function loadRuntimeConfig(): RuntimeConfig {
  const win = typeof window !== 'undefined' ? (window.__RLNK_CONFIG__ ?? {}) : {};
  const apiBaseUrl = win.apiBaseUrl ?? import.meta.env.VITE_API_BASE_URL ?? '';
  const keycloakUrl = win.keycloakUrl ?? import.meta.env.VITE_KEYCLOAK_URL ?? 'http://localhost:8080/auth';
  const keycloakRealm = win.keycloakRealm ?? import.meta.env.VITE_KEYCLOAK_REALM ?? 'rlnk';
  const keycloakClientId = win.keycloakClientId ?? import.meta.env.VITE_KEYCLOAK_CLIENT_ID ?? 'rlnk-admin';
  const requiredRole = win.requiredRole ?? import.meta.env.VITE_KEYCLOAK_REQUIRED_ROLE ?? 'rlnk-admin';
  const basePath = normalizeBasePath(import.meta.env.BASE_URL ?? '/admin/');

  return {
    apiBaseUrl: trimTrailingSlash(apiBaseUrl),
    keycloakUrl: trimTrailingSlash(keycloakUrl),
    keycloakRealm: keycloakRealm.trim(),
    keycloakClientId: keycloakClientId.trim(),
    requiredRole: requiredRole.trim(),
    basePath,
  };
}

export const runtimeConfig = loadRuntimeConfig();
