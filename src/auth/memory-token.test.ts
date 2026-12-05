import { describe, expect, it, vi } from 'vitest';
import {
  MEMORY_TOKEN_SECRET,
  MEMORY_TOKEN_SITE_SECRET,
  MSG,
  createTokenAuth,
  isRefusal,
  type VerifyToken,
} from './memory-token';
import type { SecretStore } from './secret-store';

const TOKEN = 'mt_0123456789abcdef_secret';

const memStore = (): SecretStore & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, get: (id) => map.get(id) || null, set: (id, v) => void map.set(id, v) };
};

const setup = (verify: VerifyToken = async () => 200, site = 'next.example.io') => {
  const secrets = memStore();
  const notify = vi.fn();
  const onChange = vi.fn();
  const onSignedIn = vi.fn();
  const auth = createTokenAuth({ secrets, site, verify, notify, onChange, onSignedIn });
  return { secrets, notify, onChange, onSignedIn, auth };
};

describe('memory token sign-in', () => {
  it('checks, trims and keeps a good token with its site', async () => {
    const verify = vi.fn(async () => 200);
    const t = setup(verify);
    await expect(t.auth.save(`  ${TOKEN}\n`)).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith(TOKEN);
    expect(t.secrets.map.get(MEMORY_TOKEN_SECRET)).toBe(TOKEN);
    expect(t.secrets.map.get(MEMORY_TOKEN_SITE_SECRET)).toBe('next.example.io');
    expect(t.auth.isSignedIn()).toBe(true);
    await expect(t.auth.getValidToken()).resolves.toBe(TOKEN);
    expect(t.notify).toHaveBeenCalledWith(MSG.signedIn);
    expect(t.onChange).toHaveBeenCalledOnce();
    expect(t.onSignedIn).toHaveBeenCalledOnce();
  });

  it.each(['', 'short', 'has a space inside it', `${TOKEN}é`])(
    'refuses a malformed paste %j without a request',
    async (raw) => {
      const verify = vi.fn(async () => 200);
      const t = setup(verify);
      await expect(t.auth.save(raw)).resolves.toBe(false);
      expect(verify).not.toHaveBeenCalled();
      expect(t.notify).toHaveBeenCalledWith(MSG.shape);
      expect(t.auth.isSignedIn()).toBe(false);
    }
  );

  it.each([
    [401, MSG.refused],
    [403, MSG.forbidden],
    [503, 'Could not check the token (HTTP 503). Try again later.'],
  ])('does not keep a token the server answers %i to', async (status, msg) => {
    const t = setup(async () => status);
    await expect(t.auth.save(TOKEN)).resolves.toBe(false);
    expect(t.notify).toHaveBeenCalledWith(msg);
    expect(t.secrets.map.has(MEMORY_TOKEN_SECRET)).toBe(false);
    expect(t.onSignedIn).not.toHaveBeenCalled();
  });

  it('says the server is unreachable and keeps nothing on a network error', async () => {
    const t = setup(() => Promise.reject(new Error(`boom ${TOKEN}`)));
    await expect(t.auth.save(TOKEN)).resolves.toBe(false);
    expect(t.notify).toHaveBeenCalledWith(MSG.unreachable);
    expect(t.notify.mock.calls.flat().join(' ')).not.toContain(TOKEN);
  });

  it('never replays a token saved for another site', async () => {
    const t = setup();
    t.secrets.set(MEMORY_TOKEN_SECRET, TOKEN);
    t.secrets.set(MEMORY_TOKEN_SITE_SECRET, 'evil.example.com');
    expect(t.auth.isSignedIn()).toBe(false);
    await expect(t.auth.getValidToken()).resolves.toBeNull();
  });

  it('clears a refused token once, with one notice', async () => {
    const t = setup();
    await t.auth.save(TOKEN);
    t.notify.mockClear();
    await t.auth.refused();
    await t.auth.refused();
    expect(t.notify).toHaveBeenCalledTimes(1);
    expect(t.notify).toHaveBeenCalledWith(MSG.revoked);
    expect(t.auth.isSignedIn()).toBe(false);
    expect(t.secrets.map.get(MEMORY_TOKEN_SECRET)).toBe('');
  });

  it('clears a refused token without a notice when the caller reports it', async () => {
    const t = setup();
    await t.auth.save(TOKEN);
    t.notify.mockClear();
    await t.auth.refused(true);
    expect(t.notify).not.toHaveBeenCalled();
    expect(t.auth.isSignedIn()).toBe(false);
  });

  it('blanks the token and its site on sign-out', async () => {
    const t = setup();
    await t.auth.save(TOKEN);
    await t.auth.disconnect();
    expect(t.secrets.map.get(MEMORY_TOKEN_SECRET)).toBe('');
    expect(t.secrets.map.get(MEMORY_TOKEN_SITE_SECRET)).toBe('');
    expect(t.notify).toHaveBeenLastCalledWith(MSG.signedOut);
    expect(t.auth.isSignedIn()).toBe(false);
  });
});

describe('isRefusal', () => {
  it.each([
    [401, true],
    [new Error('resolution: unauthorized'), true],
    [Object.assign(new Error('x'), { code: 'UserCanceledError' }), true],
    [403, false],
    [500, false],
    [new Error('resolution: HTTP 500'), false],
    [Object.assign(new Error('x'), { code: 'HttpError' }), false],
    [null, false],
  ])('%s -> %s', (e, want) => expect(isRefusal(e)).toBe(want));
});
