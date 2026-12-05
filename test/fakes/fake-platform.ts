// The platform host of a site: /api/memory/sync and /api/memory/memories behind a memory
// token (Bearer), with the 401 envelope a token-guarded route sends.

export interface FakeMemory {
  name: string;
  files: number;
  folders: number;
  updated: string | null;
}

export const GOOD_TOKEN = 'mt_0123456789abcdef_secret';

export interface PlatformReply {
  status: number;
  json: unknown;
}

const unauthorized: PlatformReply = {
  status: 401,
  json: { success: false, error: { code: 'UNAUTHORIZED', message: 'Missing token' } },
};

export class FakePlatform {
  token = GOOD_TOKEN;
  redirect?: number; // answer every authed call with this 3xx
  failNext?: number; // answer the next memories call with this status
  gitEndpoint: string;
  readonly memories: FakeMemory[];

  constructor(fqdn: string, memories?: FakeMemory[]) {
    this.memories = memories ?? [{ name: 'work', files: 4, folders: 1, updated: '2026-11-28' }];
    this.gitEndpoint = `https://platform.${fqdn}/files/memory/u1`;
  }

  revoke(): void {
    this.token = '';
  }

  handle(
    method: string,
    url: string,
    headers?: Record<string, string>,
    body?: string
  ): PlatformReply {
    const bearer = headers?.Authorization ?? '';
    if (!this.token || bearer !== `Bearer ${this.token}`) return unauthorized;
    if (this.redirect) return { status: this.redirect, json: null };
    const { pathname } = new URL(url);
    if (pathname === '/api/memory/sync') return this.resolution();
    if (pathname === '/api/memory/memories') return this.memoriesCall(method, body);
    return { status: 404, json: { success: false, error: { code: 'NOT_FOUND' } } };
  }

  private memoriesCall(method: string, body?: string): PlatformReply {
    const failed = this.failNext;
    this.failNext = undefined;
    if (failed) return { status: failed, json: { success: false } };
    if (method === 'GET')
      return { status: 200, json: { success: true, data: { memories: this.memories } } };
    const name = (JSON.parse(body ?? '{}') as { name?: string }).name ?? '';
    this.memories.push({ name, files: 0, folders: 0, updated: null });
    return { status: 201, json: { success: true, data: { name } } };
  }

  private resolution(): PlatformReply {
    const vaults = this.memories.map((m) => m.name);
    return {
      status: 200,
      json: { git_endpoint: this.gitEndpoint, region: 'eu', vaults, ttl: 3600 },
    };
  }
}
