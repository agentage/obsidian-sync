import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { discoverLayout, isAllowedGitEndpoint, isSiteHost, layoutOf } from './layout';

const PROBE = 'https://platform.next.example.io/api/memory/sync';
const envelope401 = { status: 401, json: { success: false, error: { code: 'UNAUTHORIZED' } } };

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
      connectUrl: 'https://agentage.io/connect',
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
  it.each(['agentage.io', 'next.example.io', 'localhost', 'localhost:3010'])('accepts %s', (s) =>
    expect(isSiteHost(s)).toBe(true)
  );
  it.each(['a.io@evil.com', 'evil.com/x', 'evil.com?x', '', '-a.io', 'a..io', 'A B'])(
    'refuses %s',
    (s) => expect(isSiteHost(s)).toBe(false)
  );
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
