import { describe, expect, it, vi } from 'vitest';
import type { GitHttpRequest, GitHttpResponse, HttpClient } from 'isomorphic-git';
import { refuseGitRedirects } from './no-redirect';

const req: GitHttpRequest = {
  url: 'https://platform.next.example.io/files/memory/u1/work.git/info/refs',
  method: 'GET',
  headers: { Authorization: 'Basic x' },
};
const answer = (statusCode: number): HttpClient => ({
  request: vi.fn(async (): Promise<GitHttpResponse> => ({
    ...req,
    headers: {},
    statusCode,
    statusMessage: '',
  })),
});

describe('git requests with a memory token', () => {
  it.each([301, 302, 307, 308])('refuse a %i', async (code) => {
    await expect(refuseGitRedirects(answer(code)).request(req)).rejects.toThrow(
      'refused a redirect'
    );
  });

  it.each([200, 401, 404])('pass a %i through', async (code) => {
    const inner = answer(code);
    await expect(refuseGitRedirects(inner).request(req)).resolves.toMatchObject({
      statusCode: code,
    });
    expect(inner.request).toHaveBeenCalledWith(req);
  });
});
