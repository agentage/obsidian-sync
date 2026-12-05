// A browser sign-in kept from before the cut talks to hosts that are gone: drop it on load,
// locally only (no revoke call), so the plugin shows one "Sign in" state.
import type { SecretStore } from './secret-store';

export const OLD_SESSION_SECRETS = [
  'agentage-memory-access-token',
  'agentage-memory-refresh-token',
  'agentage-memory-token-expires-at',
  'agentage-memory-oauth-client-id',
];

export const OLD_SESSION_NOTICE = 'Agentage Sync: sign in again with a memory token.';

/** Blank every old session secret; true when one was held. */
export function dropOldSession(secrets: SecretStore): boolean {
  let held = false;
  for (const id of OLD_SESSION_SECRETS) {
    if (!secrets.get(id)) continue;
    secrets.set(id, '');
    held = true;
  }
  return held;
}
