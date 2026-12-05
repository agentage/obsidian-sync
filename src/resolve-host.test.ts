import { describe, it, expect, vi } from 'vitest';
import { HostResolver, parseResolution, buildRepoUrl, gitMemoryFromConfig } from './resolve-host';

describe('resolve-host (R7 resolve + 1h cache)', () => {
  it('parses a well-formed resolution and defaults ttl/region/vaults', () => {
    expect(
      parseResolution({ git_endpoint: 'https://sync-eu.x/u', region: 'eu', vaults: ['a'], ttl: 60 })
    ).toEqual({
      gitEndpoint: 'https://sync-eu.x/u',
      region: 'eu',
      vaults: ['a'],
      ttl: 60,
    });
    expect(parseResolution({ git_endpoint: 'https://sync-eu.x/u' })).toMatchObject({
      region: 'default',
      vaults: [],
      ttl: 3600,
    });
  });

  it('rejects a malformed resolution', () => {
    expect(() => parseResolution({})).toThrow();
    expect(() => parseResolution(null)).toThrow();
  });

  it('builds the per-vault repo URL (no token)', () => {
    expect(buildRepoUrl('https://sync-eu.x/u/', 'personal')).toBe(
      'https://sync-eu.x/u/personal.git'
    );
  });

  it('caches within ttl and re-fetches after it expires', async () => {
    let now = 1_000_000;
    const fetchJson = vi.fn(async () => ({
      status: 200,
      json: { git_endpoint: 'https://sync-eu.x/u', ttl: 3600 },
    }));
    const r = new HostResolver('https://platform.x', fetchJson, () => now, '/api/memory/sync');

    await r.resolve('tok');
    await r.resolve('tok');
    expect(fetchJson).toHaveBeenCalledTimes(1); // 2nd within ttl → cache

    now += 3600 * 1000 + 1; // past ttl
    await r.resolve('tok');
    expect(fetchJson).toHaveBeenCalledTimes(2);
  });

  it('throws on 401 and re-fetches after invalidate()', async () => {
    let status = 401;
    const fetchJson = vi.fn(async () => ({ status, json: { git_endpoint: 'https://e/u' } }));
    const r = new HostResolver('https://platform.x', fetchJson, () => 0, '/api/memory/sync');
    await expect(r.resolve('bad')).rejects.toThrow('unauthorized');
    status = 200;
    r.invalidate();
    await expect(r.resolve('good')).resolves.toMatchObject({ gitEndpoint: 'https://e/u' });
  });
});

describe('gitMemoryFromConfig - the git memory a folder is bound to', () => {
  const cfg = (url: string) =>
    `[core]\n\trepositoryformatversion = 0\n[remote "origin"]\n\turl = ${url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`;

  it('extracts the memory from an origin remote on the resolved endpoint', () => {
    expect(gitMemoryFromConfig(cfg('https://sync.x/u/default.git'), 'https://sync.x/u')).toBe(
      'default'
    );
  });

  it('tolerates a trailing slash on the endpoint', () => {
    expect(gitMemoryFromConfig(cfg('https://sync.x/u/default.git'), 'https://sync.x/u/')).toBe(
      'default'
    );
  });

  it('returns null for a remote on a different host (a user`s own git repo)', () => {
    expect(gitMemoryFromConfig(cfg('https://github.com/me/notes.git'), 'https://sync.x/u')).toBe(
      null
    );
  });

  it('returns null when there is no origin remote', () => {
    expect(gitMemoryFromConfig('[core]\n\tbare = false\n', 'https://sync.x/u')).toBe(null);
  });
});
