// Token git requests: a 3xx the HTTP layer hands back is refused, never followed with the header.
import type { HttpClient } from 'isomorphic-git';
import { isRedirect } from '../layout';

export const refuseGitRedirects = (http: HttpClient): HttpClient => ({
  async request(req) {
    const res = await http.request(req);
    if (isRedirect(res.statusCode)) throw new Error(`refused a redirect (HTTP ${res.statusCode})`);
    return res;
  },
});
