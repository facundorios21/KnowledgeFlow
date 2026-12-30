import Keycloak from 'keycloak-js';
import { config } from './config';

/**
 * Login, registration and passwords belong to Keycloak (Authorization Code + PKCE). The
 * tokens only live in memory: after a reload, Keycloak's own session gives new ones.
 */
export const keycloak = new Keycloak(config.keycloak);

let started: Promise<boolean> | undefined;

/** Resolves to whether there is a session. Safe to call twice, as React does in development. */
export function startAuth(): Promise<boolean> {
  started ??= keycloak.init({
    onLoad: 'check-sso',
    pkceMethod: 'S256',
    checkLoginIframe: false,
    silentCheckSsoRedirectUri: `${location.origin}/silent-check-sso.html`,
  });
  return started;
}

/** A token valid for at least 30 more seconds. Without a session, goes to the login page. */
export async function getToken(): Promise<string> {
  try {
    await keycloak.updateToken(30);
  } catch {
    await keycloak.login();
  }
  return keycloak.token ?? '';
}

/** Only decides what to show: the API checks the role on every request. */
export function isAdmin(): boolean {
  return keycloak.tokenParsed?.realm_access?.roles.includes('ADMIN') ?? false;
}

export function getUserName(): string {
  const token = keycloak.tokenParsed as { name?: string; preferred_username?: string } | undefined;
  return token?.name || token?.preferred_username || '';
}
