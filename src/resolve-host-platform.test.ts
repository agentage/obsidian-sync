import { describe, expect, it, vi } from 'vitest';
import { HostResolver } from './resolve-host';
import { isAllowedGitEndpoint, PLATFORM_SYNC_PATH } from './layout';

const site = 'next.example.io';
const accept = (g: string) => isAllowedGitEndpoint(g, site);
const resolverWith = (gitEndpoint: string) => {
  const fetchJson = vi.fn(async () => ({ status: 200, json: { git_endpoint: gitEndpoint } }));
  const origin = `https://platform.${site}`;
  return { fetchJson, r: new HostResolver(origin, fetchJson, () => 0, PLATFORM_SYNC_PATH, accept) };
};

describe('resolver on the platform layout', () => {
  it('reads /api/memory/sync on the platform host', async () => {
    const { fetchJson, r } = resolverWith(`https://platform.${site}/files/memory/u1`);
    await expect(r.resolve('tok')).resolves.toMatchObject({
      gitEndpoint: `https://platform.${site}/files/memory/u1`,
    });
    expect(fetchJson).toHaveBeenCalledWith(`https://platform.${site}/api/memory/sync`, 'tok');
  });

  it('refuses a git endpoint outside the site and caches nothing', async () => {
    const { fetchJson, r } = resolverWith('https://evil.com/files/memory/u1');
    await expect(r.resolve('tok')).rejects.toThrow('resolution: git endpoint outside the site');
    await expect(r.resolve('tok')).rejects.toThrow();
    expect(fetchJson).toHaveBeenCalledTimes(2);
  });

  it('accepts any endpoint when no check is given', async () => {
    const fetchJson = vi.fn(async () => ({ status: 200, json: { git_endpoint: 'https://a/b' } }));
    const r = new HostResolver('https://platform.x', fetchJson, () => 0, PLATFORM_SYNC_PATH);
    await expect(r.resolve('t')).resolves.toMatchObject({ gitEndpoint: 'https://a/b' });
    expect(fetchJson).toHaveBeenCalledWith('https://platform.x/api/memory/sync', 't');
  });
});
