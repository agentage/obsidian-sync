// The platform host of a site: /api/memory/sync and /api/memory/memories behind a memory
// token (Bearer), with the 401 envelope a token-guarded route sends.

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
  gitEndpoint: string;
  readonly memories = [
    { name: 'work', files: 4, folders: 1, sizeBytes: 9, updated: '2026-11-28', version: 'a' },
  ];

  constructor(fqdn: string) {
    this.gitEndpoint = `https://platform.${fqdn}/files/memory/u1`;
  }

  revoke(): void {
    this.token = '';
  }

  handle(method: string, url: string, headers?: Record<string, string>): PlatformReply {
    const bearer = headers?.Authorization ?? '';
    if (!this.token || bearer !== `Bearer ${this.token}`) return unauthorized;
    if (this.redirect) return { status: this.redirect, json: null };
    const { pathname } = new URL(url);
    if (pathname === '/api/memory/sync') return this.resolution();
    if (pathname === '/api/memory/memories' && method === 'GET')
      return { status: 200, json: { success: true, data: { memories: this.memories } } };
    return { status: 404, json: { success: false, error: { code: 'NOT_FOUND' } } };
  }

  private resolution(): PlatformReply {
    const vaults = this.memories.map((m) => m.name);
    return {
      status: 200,
      json: { git_endpoint: this.gitEndpoint, region: 'eu', vaults, ttl: 3600 },
    };
  }
}
