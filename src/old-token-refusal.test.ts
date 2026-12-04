// A stored token from before the cut: the platform probe answers, the token is refused,
// and the plugin ends in one "sign in again" state with no retry and no vault loss.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { type MergeDriverCallback } from 'isomorphic-git';
import nodeHttp from 'isomorphic-git/http/node';
import { createGitClient } from './git/git-client';
import { mergeNote } from './git/merge-note';
import { createSyncController } from './sync-controller';
import { discoverLayout, PLATFORM_SYNC_PATH } from './layout';
import {
  isRefusal,
  createTokenAuth,
  MEMORY_TOKEN_SECRET,
  MEMORY_TOKEN_SITE_SECRET,
  MSG,
} from './auth/memory-token';
import { HostResolver } from './resolve-host';
import type { SecretStore } from './auth/token-store';

const SITE = 'agentage.io';
const OLD_TOKEN = 'mem_old_production_token_0123456789';
// Exactly what the platform answers to a GET with a refused token (see layout.test.ts).
const ENVELOPE_401 = {
  success: false,
  error: { code: 'UNAUTHORIZED', message: 'Invalid token' },
};

const mergeDriver: MergeDriverCallback = ({ contents }) => {
  const [b, o, t] = contents;
  const { text, clean } = mergeNote(b, o, t);
  return { cleanMerge: clean, mergedText: text };
};

function memorySecrets(seed: Record<string, string>): SecretStore & { map: Map<string, string> } {
  const map = new Map(Object.entries(seed));
  return {
    map,
    get: (id) => map.get(id) ?? null,
    set: (id, value) => void map.set(id, value),
  };
}

let server: http.Server;
let origin: string;
let hits: string[];
let root: string;

beforeEach(async () => {
  hits = [];
  // The fake platform: every request is refused, the way the cut answers an old token.
  server = http.createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`);
    if (req.url?.includes('info/refs')) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="agentage"' });
      res.end();
      return;
    }
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(ENVELOPE_401));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'old-token-'));
  vi.stubGlobal('window', { setTimeout, clearTimeout });
});

afterEach(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  fs.rmSync(root, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

const getJson = async (url: string, token?: string) => {
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    redirect: 'manual',
  });
  return { status: res.status, json: await res.json().catch(() => null) };
};

describe('stored token from before the cut', () => {
  it('the platform probe answers with the envelope, so the layout is platform', async () => {
    const kind = await discoverLayout(SITE, async () => ({ status: 401, json: ENVELOPE_401 }));
    expect(kind).toBe('platform');
    expect(PLATFORM_SYNC_PATH).toBe('/api/memory/sync');
  });

  it('one refusal clears the token, shows one sign-in state, and makes no more requests', async () => {
    const secrets = memorySecrets({
      [MEMORY_TOKEN_SECRET]: OLD_TOKEN,
      [MEMORY_TOKEN_SITE_SECRET]: SITE,
    });
    const notify = vi.fn();
    const onChange = vi.fn();
    const auth = createTokenAuth({
      secrets,
      site: SITE,
      verify: async (t) => (await getJson(`${origin}${PLATFORM_SYNC_PATH}`, t)).status,
      notify,
      onChange,
    });
    const resolver = new HostResolver(origin, getJson, () => Date.now(), PLATFORM_SYNC_PATH);

    // One sync attempt, shaped like main.ts syncNow: resolve, then refuse.
    const attempt = async (): Promise<string> => {
      const token = await auth.getValidToken();
      if (!token) return MSG.signedOut;
      try {
        await resolver.resolve(token);
        return 'ok';
      } catch (e) {
        if (!isRefusal(e)) throw e;
        await auth.refused(true);
        return MSG.revoked;
      }
    };

    expect(await attempt()).toBe(MSG.revoked);
    expect(hits).toHaveLength(1);
    expect(auth.isSignedIn()).toBe(false);
    expect(secrets.map.get(MEMORY_TOKEN_SECRET)).toBe('');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled(); // the sync result carries the one notice

    // Later attempts (auto sync, command, reload path) do not call the server again.
    expect(await attempt()).toBe(MSG.signedOut);
    expect(await attempt()).toBe(MSG.signedOut);
    expect(hits).toHaveLength(1);
  });

  it('a git 401 is a refusal, and the vault notes stay as they are', async () => {
    const vault = path.join(root, 'vault');
    fs.mkdirSync(vault);
    fs.writeFileSync(path.join(vault, 'note.md'), '# my note\n');
    const client = createGitClient({ fs, http: nodeHttp }, mergeDriver);
    const ctrl = createSyncController({
      client,
      fs,
      dir: vault,
      now: () => '2026-12-04T00:00:00.000Z',
    });

    const err = await ctrl
      .syncNow({ url: `${origin}/agentage/main.git`, token: OLD_TOKEN })
      .catch((e: unknown) => e);

    expect(isRefusal(err)).toBe(true);
    expect(hits.some((h) => h.includes('info/refs'))).toBe(true);
    expect(fs.readFileSync(path.join(vault, 'note.md'), 'utf8')).toBe('# my note\n');
  });
});
