import { UserManager, WebStorageStateStore } from 'oidc-client-ts';
import { runtimeConfig } from '../config';

export interface DecodedTokenClaims {
  sub?: string;
  preferred_username?: string;
  email?: string;
  name?: string;
  realm_access?: { roles?: string[] };
  resource_access?: Record<string, { roles?: string[] }>;
}

let cachedManager: UserManager | null = null;

export function getUserManager(): UserManager {
  if (cachedManager) {
    return cachedManager;
  }

  const origin = window.location.origin;
  const base = runtimeConfig.basePath;

  cachedManager = new UserManager({
    authority: `${runtimeConfig.keycloakUrl}/realms/${runtimeConfig.keycloakRealm}`,
    client_id: runtimeConfig.keycloakClientId,
    redirect_uri: `${origin}${base}callback`,
    post_logout_redirect_uri: `${origin}${base}`,
    response_type: 'code',
    scope: 'openid profile email',
    automaticSilentRenew: true,
    loadUserInfo: false,
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
  });

  return cachedManager;
}

export function decodeJwtClaims(token: string | undefined): DecodedTokenClaims | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const json = atob(padded);
    return JSON.parse(json) as DecodedTokenClaims;
  } catch {
    return null;
  }
}

export function extractRoles(claims: DecodedTokenClaims | null): string[] {
  if (!claims) return [];
  const roles = new Set<string>(claims.realm_access?.roles ?? []);
  if (claims.resource_access) {
    for (const entry of Object.values(claims.resource_access)) {
      for (const role of entry.roles ?? []) {
        roles.add(role);
      }
    }
  }
  return Array.from(roles);
}
