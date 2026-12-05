import { describe, it, expect, afterEach, vi } from 'vitest';
import { obsidianMockFactory } from '../fakes/obsidian';
vi.mock('obsidian', () => obsidianMockFactory());

import { bootReady, signIn, syncStateOf, MEMORY, type Handles } from './_helpers';
import { OLD_SESSION_SECRETS } from '../../src/auth/old-session';

// Sign in with a memory token, and the one state a session from before the cut ends in.

describe('account lifecycle', () => {
  let h: Handles;
  afterEach(async () => h.teardown());

  it('signs in with a memory token on the platform host only, dot goes green', async () => {
    h = await bootReady();
    expect(h.plugin.isSignedIn()).toBe(false); // gray dot at boot
    expect(h.router.calls).toEqual([]); // no request on load

    await signIn(h);
    expect(h.plugin.isSignedIn()).toBe(true);
    const hosts = new Set(h.router.calls.map((c) => new URL(c.url).host));
    expect([...hosts]).toEqual(['platform.test.local']);

    await h.plugin.selectVault(MEMORY);
    expect(syncStateOf(h)).not.toBe('error');
    expect(h.plugin.currentVault()).toBe(MEMORY);
  });

  it('drops an old browser session on load: signed out, no request', async () => {
    const seedSecrets = Object.fromEntries(OLD_SESSION_SECRETS.map((id) => [id, 'old']));
    h = await bootReady({ seedSecrets });
    expect(h.plugin.isSignedIn()).toBe(false);
    for (const id of OLD_SESSION_SECRETS) expect(h.secrets.peek(id)).toBe('');
    expect(h.router.calls).toEqual([]);
  });
});
