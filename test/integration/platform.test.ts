import { describe, it, expect, afterEach, vi } from 'vitest';
import { obsidianMockFactory } from '../fakes/obsidian';
vi.mock('obsidian', () => obsidianMockFactory());

import { bootReady, signIn, MEMORY, type Handles } from './_helpers';
import { GOOD_TOKEN } from '../fakes/fake-platform';
import { MEMORY_TOKEN_SECRET, MSG } from '../../src/auth/memory-token';

// Layout discovery on the sign-in click, and memory token sign-in on the platform host.

type TokenPlugin = {
  wantsToken(): boolean;
  usesToken(): boolean;
  connectUrl(): string;
  saveToken(raw: string): Promise<boolean>;
  signInWithBrowser(): void;
};
const tp = (h: Handles): TokenPlugin => h.plugin as unknown as TokenPlugin;
const hosts = (h: Handles): string[] => [
  ...new Set(h.router.calls.map((c) => new URL(c.url).host)),
];

async function clickSignIn(h: Handles): Promise<void> {
  h.plugin.openSignIn();
  await vi.waitFor(() => {
    if (!h.router.calls.some((c) => c.url.includes('platform.'))) throw new Error('no probe');
  });
  await vi.waitFor(() => {
    if (!tp(h).wantsToken() && h.openedUrls.length === 0) throw new Error('not decided');
  });
}

describe('old hosts (no platform host on the site)', () => {
  let h: Handles;
  afterEach(async () => h.teardown());

  it('makes no request on load', async () => {
    h = await bootReady();
    expect(h.router.calls).toEqual([]);
  });

  it('probes once with no credential, then signs in with OAuth on the old hosts', async () => {
    h = await bootReady();
    await signIn(h);
    const probes = h.router.calls.filter((c) => c.url.includes('platform.'));
    expect(probes).toHaveLength(1);
    expect(probes[0].url).toBe('https://platform.test.local/api/memory/sync');
    expect(probes[0].headers?.Authorization).toBeUndefined();
    expect(h.plugin.isSignedIn()).toBe(true);
    expect(tp(h).wantsToken()).toBe(false);
    expect(tp(h).usesToken()).toBe(false);
    expect(tp(h).connectUrl()).toBe('https://platform.agentage.io/memory/connect');

    h.router.reset();
    const list = await h.plugin.listVaults();
    expect(list.ok).toBe(true);
    expect(hosts(h)).toEqual(['api.test.local']);
  });
});

describe('platform host', () => {
  let h: Handles;
  afterEach(async () => {
    vi.restoreAllMocks();
    await h.teardown();
  });

  const signInWithToken = async (): Promise<void> => {
    h = await bootReady({ platform: true });
    await clickSignIn(h);
    expect(await tp(h).saveToken(GOOD_TOKEN)).toBe(true);
  };

  it('shows the token field instead of OAuth after the probe', async () => {
    h = await bootReady({ platform: true });
    await clickSignIn(h);
    expect(tp(h).wantsToken()).toBe(true);
    expect(h.openedUrls).toEqual([]);
    expect(h.router.calls.some((c) => c.url.includes('auth.'))).toBe(false);
    expect(tp(h).connectUrl()).toBe('https://platform.test.local/memory/connect');
  });

  it('probes once when Sign in is clicked twice during the probe', async () => {
    h = await bootReady({ platform: true });
    h.plugin.openSignIn();
    h.plugin.openSignIn();
    await clickSignIn(h);
    expect(h.router.calls.filter((c) => c.url.includes('platform.'))).toHaveLength(1);
  });

  it('goes back to OAuth with Sign in with browser', async () => {
    h = await bootReady({ platform: true });
    await clickSignIn(h);
    tp(h).signInWithBrowser();
    expect(tp(h).wantsToken()).toBe(false);
    await vi.waitFor(() => {
      if (h.openedUrls.length === 0) throw new Error('no authorize URL yet');
    });
    expect(h.openedUrls[0]).toContain('https://auth.test.local/');
  });

  it('refuses a redirect on token requests', async () => {
    await signInWithToken();
    h.platform!.redirect = 302;
    expect(await h.plugin.listVaults()).toEqual({
      ok: false,
      error: 'Refused a redirect (HTTP 302).',
    });
    expect(await h.plugin.createVault('new')).toEqual({
      ok: false,
      error: 'Refused a redirect (HTTP 302).',
    });
    await h.plugin.selectVault(MEMORY);
    const r = await h.plugin.syncNow();
    expect(r.message).toContain('refused a redirect');
    expect(h.plugin.isSignedIn()).toBe(true);
  });

  it('does not keep a token whose check is redirected', async () => {
    h = await bootReady({ platform: true });
    await clickSignIn(h);
    h.platform!.redirect = 307;
    expect(await tp(h).saveToken(GOOD_TOKEN)).toBe(false);
    expect(h.plugin.isSignedIn()).toBe(false);
  });

  it('refuses a wrong token and keeps nothing', async () => {
    h = await bootReady({ platform: true });
    await clickSignIn(h);
    expect(await tp(h).saveToken('mt_wrong_wrong_wrong_wrong')).toBe(false);
    expect(h.plugin.isSignedIn()).toBe(false);
    expect(h.secrets.peek(MEMORY_TOKEN_SECRET)).toBeNull();
  });

  it('keeps a good token in secret storage only, and talks only to the platform host', async () => {
    const logs = [
      vi.spyOn(console, 'debug'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'error'),
    ];
    await signInWithToken();
    expect(h.plugin.isSignedIn()).toBe(true);
    expect(tp(h).usesToken()).toBe(true);
    expect(h.secrets.peek(MEMORY_TOKEN_SECRET)).toBe(GOOD_TOKEN);
    expect(JSON.stringify(h.plugin.settings)).not.toContain(GOOD_TOKEN);

    const list = await h.plugin.listVaults();
    expect(list).toMatchObject({ ok: true, vaults: [{ name: 'work', files: 4, folders: 1 }] });
    expect(hosts(h)).toEqual(['platform.test.local']);
    expect(
      logs
        .flatMap((s) => s.mock.calls)
        .flat()
        .join(' ')
    ).not.toContain(GOOD_TOKEN);
  });

  it('refuses a git endpoint outside the site before any git request', async () => {
    await signInWithToken();
    h.platform!.gitEndpoint = 'https://evil.example.com/files/memory/u1';
    await h.plugin.selectVault(MEMORY);
    const r = await h.plugin.syncNow();
    expect(r.ok).toBe(false);
    expect(r.message).toContain('git endpoint outside the site');
    expect(r.message).not.toContain(GOOD_TOKEN);
    expect(hosts(h)).not.toContain('evil.example.com');
  });

  it('signs out on a revoked token, once, and shows the token field again', async () => {
    await signInWithToken();
    h.platform!.revoke();
    const list = await h.plugin.listVaults();
    expect(list.ok).toBe(false);
    expect(h.plugin.isSignedIn()).toBe(false);
    expect(tp(h).wantsToken()).toBe(true);
    const before = h.router.calls.length;
    expect((await h.plugin.syncNow()).ok).toBe(false);
    expect(h.router.calls.length).toBe(before);
  });

  it('signs out on a 401 from the sync resolution', async () => {
    await signInWithToken();
    await h.plugin.selectVault(MEMORY);
    h.platform!.revoke();
    const r = await h.plugin.syncNow();
    expect(r).toEqual({ ok: false, message: MSG.revoked });
    expect(h.plugin.isSignedIn()).toBe(false);
  });

  it('blanks the token on sign-out and goes back to the sign-in button', async () => {
    await signInWithToken();
    await h.plugin.disconnect();
    expect(h.secrets.peek(MEMORY_TOKEN_SECRET)).toBe('');
    expect(h.plugin.isSignedIn()).toBe(false);
    expect(tp(h).wantsToken()).toBe(false);
  });
});
