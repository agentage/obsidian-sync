import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  discoverLayout,
  isAllowedGitEndpoint,
  isRedirect,
  isSiteHost,
  layoutOf,
  refuseRedirects,
} from './layout';

const PROBE = 'https://platform.next.example.io/api/memory/sync';
// Exactly what platform.next.agentage.io/api/memory/sync answers to a GET with no token.
const envelope401 = {
  status: 401,
  json: { success: false, error: { code: 'UNAUTHORIZED', message: 'Missing token', agcid: 'x' } },
};

beforeEach(() => vi.stubGlobal('window', { setTimeout, clearTimeout }));
afterEach(() => vi.unstubAllGlobals());

describe('layoutOf', () => {
  it('keeps the old hosts for the legacy layout', () => {
    expect(layoutOf('legacy', 'agentage.io')).toEqual({
      kind: 'legacy',
      syncBase: 'https://sync.agentage.io',
      syncPath: '/.well-known/agentage-sync',
      memoriesUrl: 'https://api.agentage.io/api/memories',
      dashboardBase: 'https://dashboard.agentage.io/memories',
      connectUrl: 'https://platform.agentage.io/memory/connect',
    });
  });

  it('puts every path on the platform host for the platform layout', () => {
    expect(layoutOf('platform', 'next.example.io')).toEqual({
      kind: 'platform',
      syncBase: 'https://platform.next.example.io',
      syncPath: '/api/memory/sync',
      memoriesUrl: 'https://platform.next.example.io/api/memory/memories',
      dashboardBase: 'https://platform.next.example.io/memory',
      connectUrl: 'https://platform.next.example.io/memory/connect',
    });
  });
});

describe('isSiteHost', () => {
  it.each(['agentage.io', 'next.example.io', 'next.example.io:3010'])('accepts %s', (s) =>
    expect(isSiteHost(s)).toBe(true)
  );
  it.each([
    'a.io@evil.com',
    'evil.com/x',
    'evil.com?x',
    '',
    '-a.io',
    'a..io',
    'A B',
    'com',
    'localhost',
    'localhost:3010',
  ])('refuses %s', (s) => expect(isSiteHost(s)).toBe(false));
});

describe('isAllowedGitEndpoint', () => {
  const site = 'next.example.io';
  it.each([
    'https://platform.next.example.io/files/memory/u1',
    'https://next.example.io/files/memory/u1',
    'https://git.eu.next.example.io/u1',
    'https://PLATFORM.next.example.io/u1',
    'https://platform.next.example.io:443/u1',
  ])('accepts %s', (url) => expect(isAllowedGitEndpoint(url, site)).toBe(true));

  it.each([
    'http://platform.next.example.io/u1',
    'https://evil.com/u1',
    'https://next.example.io.evil.com/u1',
    'https://evilnext.example.io/u1',
    'https://x-access-token:t@platform.next.example.io/u1',
    'https://user@platform.next.example.io/u1',
    'https://platform.next.example.io:8443/u1',
    'not a url',
  ])('refuses %s', (url) => expect(isAllowedGitEndpoint(url, site)).toBe(false));

  it('refuses everything when the site itself is not a host name', () => {
    expect(isAllowedGitEndpoint('https://evil.com/u1', 'x.io@evil.com')).toBe(false);
  });
});

describe('discoverLayout', () => {
  it('finds the platform layout on the 401 envelope, probing once with no credential', async () => {
    const get = vi.fn(async () => envelope401);
    await expect(discoverLayout('next.example.io', get)).resolves.toBe('platform');
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(PROBE);
  });

  it('finds the platform layout on a 200 resolution', async () => {
    const get = async () => ({ status: 200, json: { git_endpoint: 'https://x/u' } });
    await expect(discoverLayout('next.example.io', get)).resolves.toBe('platform');
  });

  it.each([
    ['a DNS failure', () => Promise.reject(new Error('getaddrinfo ENOTFOUND'))],
    ['a 404', async () => ({ status: 404, json: null })],
    ['a 502', async () => ({ status: 502, json: { success: false } })],
    ['a 200 HTML page', async () => ({ status: 200, json: null })],
    ['a 200 without git_endpoint', async () => ({ status: 200, json: { ok: true } })],
    ['a 401 that is not JSON', async () => ({ status: 401, json: null })],
    ['a generic 401 envelope', async () => ({ status: 401, json: { success: false } })],
    [
      'a 401 with another code',
      async () => ({ status: 401, json: { success: false, error: { code: 'X', message: 'm' } } }),
    ],
    [
      'a 401 with no message',
      async () => ({ status: 401, json: { success: false, error: { code: 'UNAUTHORIZED' } } }),
    ],
    ['a 302', async () => ({ status: 302, json: null })],
  ])('keeps the old hosts on %s', async (_name, get) => {
    await expect(discoverLayout('agentage.io', get)).resolves.toBe('legacy');
  });

  it('keeps the old hosts when the probe hangs past the timeout', async () => {
    const get = () => new Promise<never>(() => undefined);
    await expect(discoverLayout('agentage.io', get, 20)).resolves.toBe('legacy');
  });

  it('never probes a site value that is not a host name', async () => {
    const get = vi.fn(async () => envelope401);
    await expect(discoverLayout('evil.com/x', get)).resolves.toBe('legacy');
    expect(get).not.toHaveBeenCalled();
  });
});

describe('redirects on token requests', () => {
  it('knows a 3xx', () => {
    expect([300, 301, 302, 307, 308, 399].every(isRedirect)).toBe(true);
    expect([200, 299, 400, 401].some(isRedirect)).toBe(false);
  });

  it('refuses a 3xx and passes other answers through', async () => {
    const get = vi.fn(async (_u: string, _t?: string) => ({ status: 302, json: null }));
    await expect(refuseRedirects(get)('https://x', 'tok')).rejects.toThrow('refused a redirect');
    expect(get).toHaveBeenCalledWith('https://x', 'tok');
    const ok = refuseRedirects(async () => ({ status: 401, json: 1 }));
    await expect(ok()).resolves.toEqual({ status: 401, json: 1 });
  });
});

describe('styles', () => {
  const css = readFileSync('styles.css', 'utf8');
  it('reserves two description lines on the connect row', () => {
    expect(css).toMatch(/\.ams-connect \.setting-item-description \{\s*min-height:/);
  });
  it('styles the token input', () => {
    expect(css).toMatch(/\.ams-token-input \{[^}]*width:/);
  });
});
