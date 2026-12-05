import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { isAllowedGitEndpoint, isRedirect, isSiteHost, layoutOf, refuseRedirects } from './layout';

describe('layoutOf', () => {
  it('puts every path on the platform host for the platform layout', () => {
    expect(layoutOf('next.example.io')).toEqual({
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
