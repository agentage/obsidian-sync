// The platform host of a site: memory sync, the memory list, the dashboard and the connect page.

export interface Layout {
  syncBase: string;
  syncPath: string;
  memoriesUrl: string;
  dashboardBase: string;
  connectUrl: string;
}

export const PLATFORM_SYNC_PATH = '/api/memory/sync';

const LABEL = '[a-z0-9]([a-z0-9-]*[a-z0-9])?';
const SITE_HOST = new RegExp(`^${LABEL}(\\.${LABEL})+(:[0-9]{1,5})?$`);

/** A host name of two labels or more with an optional port: no scheme, path or user part. */
export const isSiteHost = (site: string): boolean => SITE_HOST.test(site);

export const platformOrigin = (site: string): string => `https://platform.${site}`;

export const layoutOf = (site: string): Layout => ({
  syncBase: platformOrigin(site),
  syncPath: PLATFORM_SYNC_PATH,
  memoriesUrl: `${platformOrigin(site)}/api/memory/memories`,
  dashboardBase: `${platformOrigin(site)}/memory`,
  connectUrl: `${platformOrigin(site)}/memory/connect`,
});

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

export const isRedirect = (status: number): boolean => status >= 300 && status < 400;

/** Wrap a token-bearing GET: a 3xx it can see is refused, so the token never follows it. */
export const refuseRedirects =
  <A extends unknown[], R extends { status: number }>(get: (...args: A) => Promise<R>) =>
  async (...args: A): Promise<R> => {
    const res = await get(...args);
    if (isRedirect(res.status)) throw new Error(`refused a redirect (HTTP ${res.status})`);
    return res;
  };
