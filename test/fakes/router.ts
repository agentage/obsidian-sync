import type { RequestUrlParam, RequestUrlResponse } from 'obsidian';
import type { FakePlatform } from './fake-platform';

// The single requestUrl seam: every HTTP call the assembled plugin makes goes through here.
// Only platform.<fqdn> answers; every other host is a 404. Counts calls so a test can assert
// "re-sync is zero-HTTP".

export interface RouterOptions {
  fqdn: string; // active site fqdn, e.g. 'test.local'
  platform: FakePlatform;
}

export class Router {
  calls: Array<{ method: string; url: string; headers?: Record<string, string> }> = [];
  private opts: RouterOptions;

  constructor(opts: RouterOptions) {
    this.opts = opts;
  }

  callCount(): number {
    return this.calls.length;
  }
  reset(): void {
    this.calls = [];
  }

  private reply(status: number, json: unknown): RequestUrlResponse {
    const text = JSON.stringify(json);
    return {
      status,
      headers: {},
      arrayBuffer: new ArrayBuffer(0),
      json,
      text,
    } as unknown as RequestUrlResponse;
  }

  /** The vi.mock('obsidian').requestUrl implementation. */
  requestUrl = async (param: RequestUrlParam | string): Promise<RequestUrlResponse> => {
    const p = typeof param === 'string' ? { url: param } : param;
    const method = p.method ?? 'GET';
    const url = p.url;
    const headers = p.headers;
    this.calls.push({ method, url, headers });
    const host = new URL(url).host;
    if (host !== `platform.${this.opts.fqdn}`)
      return this.reply(404, { error: `no fake for host ${host}` });
    const body = typeof p.body === 'string' ? p.body : undefined;
    const r = this.opts.platform.handle(method, url, headers, body);
    return this.reply(r.status, r.json);
  };
}
