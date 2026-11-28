// Token sign-in for the platform layout: the user pastes a memory token from the connect page.
// It lives in secret storage with the site it was saved for, never in data.json or auth.json.
import type { SecretStore } from './token-store';

export const MEMORY_TOKEN_SECRET = 'agentage-memory-token';
export const MEMORY_TOKEN_SITE_SECRET = 'agentage-memory-token-site';

/** The HTTP status of GET platform.<site>/api/memory/sync with the token as Bearer. */
export type VerifyToken = (token: string) => Promise<number>;

export interface TokenAuthDeps {
  secrets: SecretStore;
  site: string;
  verify: VerifyToken;
  notify: (msg: string) => void;
  onChange?: () => void;
  onSignedIn?: () => void;
}

export interface TokenAuth {
  isSignedIn(): boolean;
  getValidToken(): Promise<string | null>;
  save(raw: string): Promise<boolean>;
  /** quiet: the caller shows the message itself (a sync result), so no second notice. */
  refused(quiet?: boolean): Promise<void>;
  disconnect(): Promise<void>;
}

const TOKEN_SHAPE = /^[\x21-\x7e]{16,4096}$/;

export const MSG = {
  shape: 'Paste the whole memory token. It has no spaces.',
  refused: 'This token was refused. Make a new token on the connect page and paste it here.',
  forbidden: 'This token has no access to your memory. Make a new token on the connect page.',
  unreachable: 'Could not reach Agentage to check the token. Try again later.',
  signedIn: 'Signed in to Agentage.',
  revoked:
    'Your memory token was refused. It may be expired or revoked. Paste a new one in settings.',
  signedOut: 'Signed out. The token stays valid until you revoke it on the tokens page.',
} as const;

const statusMessage = (status: number): string | null => {
  if (status >= 200 && status < 300) return null;
  if (status === 401) return MSG.refused;
  if (status === 403) return MSG.forbidden;
  return `Could not check the token (HTTP ${status}). Try again later.`;
};

/** A status or sync error that means the server refused the token (401, git auth cancel). */
export const isRefusal = (e: unknown): boolean =>
  e === 401 ||
  (e instanceof Error && e.message === 'resolution: unauthorized') ||
  (!!e && typeof e === 'object' && (e as { code?: unknown }).code === 'UserCanceledError');

const storedToken = ({ secrets, site }: TokenAuthDeps): string | null => {
  const token = secrets.get(MEMORY_TOKEN_SECRET);
  return token && secrets.get(MEMORY_TOKEN_SITE_SECRET) === site ? token : null;
};

const clearToken = ({ secrets }: TokenAuthDeps): void => {
  secrets.set(MEMORY_TOKEN_SECRET, '');
  secrets.set(MEMORY_TOKEN_SITE_SECRET, '');
};

const checkToken = async (deps: TokenAuthDeps, token: string): Promise<string | null> => {
  if (!TOKEN_SHAPE.test(token)) return MSG.shape;
  try {
    return statusMessage(await deps.verify(token));
  } catch {
    return MSG.unreachable;
  }
};

async function saveToken(deps: TokenAuthDeps, raw: string): Promise<boolean> {
  const token = raw.trim();
  const problem = await checkToken(deps, token);
  if (problem) {
    deps.notify(problem);
    return false;
  }
  deps.secrets.set(MEMORY_TOKEN_SECRET, token);
  deps.secrets.set(MEMORY_TOKEN_SITE_SECRET, deps.site);
  deps.notify(MSG.signedIn);
  deps.onChange?.();
  deps.onSignedIn?.();
  return true;
}

async function refuseToken(deps: TokenAuthDeps, quiet: boolean): Promise<void> {
  if (!storedToken(deps)) return;
  clearToken(deps);
  if (!quiet) deps.notify(MSG.revoked);
  deps.onChange?.();
}

async function signOut(deps: TokenAuthDeps): Promise<void> {
  clearToken(deps);
  deps.onChange?.();
  deps.notify(MSG.signedOut);
}

export const createTokenAuth = (deps: TokenAuthDeps): TokenAuth => ({
  isSignedIn: () => storedToken(deps) !== null,
  getValidToken: async () => storedToken(deps),
  save: (raw) => saveToken(deps, raw),
  refused: (quiet = false) => refuseToken(deps, quiet),
  disconnect: () => signOut(deps),
});
