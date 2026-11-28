import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import nodeHttp from 'isomorphic-git/http/node';
import { startGitServer, type GitServer } from './git-test-server';
import { createGitClient } from './git-client';

// A memory token goes to git only as a Basic header; it must never land in .git on disk.
const TOKEN = 'mt_0123456789abcdef_secret';
const client = createGitClient({ fs, http: nodeHttp }, () => ({
  cleanMerge: true,
  mergedText: '',
}));

let root: string;
let work: string;
let srv: GitServer;

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'gitsrv-'));
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'work-'));
  execFileSync('git', ['init', '--bare', '-q', '-b', 'main', path.join(root, 'app.git')]);
  srv = await startGitServer(root);
});
afterEach(async () => {
  await srv.close();
  fs.rmSync(root, { recursive: true, force: true });
  fs.rmSync(work, { recursive: true, force: true });
});

const readTree = (dir: string): string =>
  fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => fs.readFileSync(path.join(e.parentPath, e.name), 'latin1'))
    .join('\n');

describe('git credentials with a memory token', () => {
  it('seeds and pushes with the token, and .git holds no copy of it', async () => {
    const url = srv.url('app.git');
    const ctx = { dir: work, url, token: TOKEN };
    fs.writeFileSync(path.join(work, 'note.md'), '# hi\n');
    await client.init(ctx);
    await client.addRemote(ctx);
    await client.add(ctx, 'note.md');
    await client.commit(ctx, 'seed');
    await expect(client.push(ctx)).resolves.toEqual({ conflicted: [] });
    const config = fs.readFileSync(path.join(work, '.git', 'config'), 'utf8');
    expect(config).toContain(`url = ${url}`);
    expect(readTree(path.join(work, '.git'))).not.toContain(TOKEN);
    expect(readTree(path.join(work, '.git'))).not.toContain(btoa(`x-access-token:${TOKEN}`));
  });
});
