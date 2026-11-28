// Which server layout a site runs: the old hosts (sync., api., dashboard.) or one platform
// host that serves memory under /api/memory. Pure; the probe GET is injected.
import { CONNECT_URL } from './settings';

export type LayoutKind = 'legacy' | 'platform';

export interface Layout {
  kind: LayoutKind;
  syncBase: string;
  syncPath: string;
  memoriesUrl: string;
  dashboardBase: string;
  connectUrl: string;
}

export type ProbeGet = (url: string) => Promise<{ status: number; json: unknown }>;

export const LEGACY_SYNC_PATH = '/.well-known/agentage-sync';
export const PLATFORM_SYNC_PATH = '/api/memory/sync';
export const PROBE_TIMEOUT_MS = 5000;

const LABEL = '[a-z0-9]([a-z0-9-]*[a-z0-9])?';
const SITE_HOST = new RegExp(`^${LABEL}(\\.${LABEL})+(:[0-9]{1,5})?$`);

/** A host name of two labels or more with an optional port: no scheme, path or user part. */
export const isSiteHost = (site: string): boolean => SITE_HOST.test(site);

export const platformOrigin = (site: string): string => `https://platform.${site}`;

const legacyLayout = (site: string): Layout => ({
  kind: 'legacy',
  syncBase: `https://sync.${site}`,
  syncPath: LEGACY_SYNC_PATH,
  memoriesUrl: `https://api.${site}/api/memories`,
  dashboardBase: `https://dashboard.${site}/memories`,
  connectUrl: CONNECT_URL,
});

const platformLayout = (site: string): Layout => ({
  kind: 'platform',
  syncBase: platformOrigin(site),
  syncPath: PLATFORM_SYNC_PATH,
  memoriesUrl: `${platformOrigin(site)}/api/memory/memories`,
  dashboardBase: `${platformOrigin(site)}/memory`,
  connectUrl: `${platformOrigin(site)}/memory/connect`,
});

export const layoutOf = (kind: LayoutKind, site: string): Layout =>
  kind === 'platform' ? platformLayout(site) : legacyLayout(site);

// URL.canParse needs a newer Electron than some installs run.
const parseUrl = (raw: string): URL | null => {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
};

/** The token may go to the git host only when it is https, has no user part and is the site
 * or a subdomain of it (same port). */
export function isAllowedGitEndpoint(raw: string, site: string): boolean {
  const url = isSiteHost(site) ? parseUrl(raw) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.host.toLowerCase();
  const own = site.toLowerCase();
  return host === own || host.endsWith(`.${own}`);
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';

// The platform's own 401: {"success":false,"error":{"code":"UNAUTHORIZED","message":...}}.
const isPlatform401 = (json: unknown): boolean =>
  isObject(json) &&
  json.success === false &&
  isObject(json.error) &&
  json.error.code === 'UNAUTHORIZED' &&
  typeof json.error.message === 'string';

// 200 with a resolution, or the platform's 401 envelope: the route exists.
const answers = (r: { status: number; json: unknown }): boolean =>
  (r.status === 200 && isObject(r.json) && typeof r.json.git_endpoint === 'string') ||
  (r.status === 401 && isPlatform401(r.json));

export const isRedirect = (status: number): boolean => status >= 300 && status < 400;

/** Wrap a token-bearing GET: a 3xx it can see is refused, so the token never follows it. */
export const refuseRedirects =
  <A extends unknown[], R extends { status: number }>(get: (...args: A) => Promise<R>) =>
  async (...args: A): Promise<R> => {
    const res = await get(...args);
    if (isRedirect(res.status)) throw new Error(`refused a redirect (HTTP ${res.status})`);
    return res;
  };

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('probe: timeout')), ms);
    p.then(resolve, reject).finally(() => window.clearTimeout(timer));
  });

/** Probe `platform.<site>` once, with no credential. Any failure keeps the old hosts. */
export async function discoverLayout(
  site: string,
  get: ProbeGet,
  timeoutMs = PROBE_TIMEOUT_MS
): Promise<LayoutKind> {
  if (!isSiteHost(site)) return 'legacy';
  try {
    const res = await withTimeout(get(`${platformOrigin(site)}${PLATFORM_SYNC_PATH}`), timeoutMs);
    return answers(res) ? 'platform' : 'legacy';
  } catch {
    return 'legacy';
  }
}
