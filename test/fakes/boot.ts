import type { App, PluginManifest, Platform as PlatformType } from 'obsidian';
import * as obsidian from 'obsidian';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeVault } from './fake-vault';
import { fakeSecrets, type FakeSecrets } from './fake-secrets';
import { Router } from './router';
import { FakePlatform, GOOD_TOKEN, type FakeMemory } from './fake-platform';
import { requestUrlMock, makeFakeApp } from './obsidian';

// bootPlugin(): assemble the REAL AgentageMemoryPlugin against the fully-mocked host + fakes and
// run its actual onload(). The ONLY injection seams are requestUrl (mocked) + the property-shaped
// fake app - main.ts has no DI constructor, so this file is the single point that must change if
// the plugin's Obsidian wiring changes. Returns handles + a teardown.

export interface BootOptions {
  fqdn?: string;
  files?: Record<string, string>;
  memories?: FakeMemory[];
  desktop?: boolean; // Platform.isDesktopApp
  /** Old browser sign-in secrets to seed before load (a session from before the cut). */
  seedSecrets?: Record<string, string>;
  /** Saved data.json content to load. */
  data?: Record<string, unknown>;
}

export interface Handles {
  plugin: import('../../src/main').default;
  vault: FakeVault;
  router: Router;
  platform: FakePlatform;
  secrets: FakeSecrets;
  configDir: string;
  /** URLs passed to window.open (the dashboard). */
  openedUrls: string[];
  teardown: () => Promise<void>;
}

type WindowStub = {
  open: (url: string) => void;
  setInterval: (fn: () => void, ms: number) => number;
  clearInterval: (id: number) => void;
  setTimeout: (fn: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
};

export async function bootPlugin(opts: BootOptions = {}): Promise<Handles> {
  const fqdn = opts.fqdn ?? 'test.local';

  const vault = new FakeVault(opts.files ?? {});
  const secrets = fakeSecrets();
  for (const [id, v] of Object.entries(opts.seedSecrets ?? {})) secrets.setSecret(id, v);
  const platform = new FakePlatform(fqdn, opts.memories);
  const router = new Router({ fqdn, platform });

  requestUrlMock.mockImplementation(router.requestUrl);

  // A throwaway config dir so vaults.json writes never touch ~/.agentage.
  const configDir = await fs.mkdtemp(join(tmpdir(), 'ams-e2e-'));
  const prevConfigDir = process.env.AGENTAGE_CONFIG_DIR;
  const prevSiteFqdn = process.env.AGENTAGE_SITE_FQDN;
  process.env.AGENTAGE_CONFIG_DIR = configDir;
  process.env.AGENTAGE_SITE_FQDN = fqdn;

  const desktop = opts.desktop ?? false;
  (obsidian.Platform as unknown as typeof PlatformType & { isDesktopApp: boolean }).isDesktopApp =
    desktop;

  const openedUrls: string[] = [];
  const timers = new Set<ReturnType<typeof setInterval>>();
  const windowStub: WindowStub = {
    open: (url: string) => void openedUrls.push(url),
    setInterval: (fn, ms) => {
      const id = setInterval(fn, ms);
      timers.add(id);
      return id as unknown as number;
    },
    clearInterval: (id) => clearInterval(id as unknown as ReturnType<typeof setInterval>),
    setTimeout: (fn, ms) => setTimeout(fn, ms) as unknown as number,
    clearTimeout: (id) => clearTimeout(id as unknown as ReturnType<typeof setTimeout>),
  };
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = windowStub;

  const { default: AgentageMemoryPlugin } = await import('../../src/main');
  const app = makeFakeApp(vault, secrets) as unknown as App;
  const manifest = { id: 'agentage-memory', version: '0.0.0' } as unknown as PluginManifest;
  const plugin = new AgentageMemoryPlugin(app, manifest);
  if (opts.data) plugin.loadData = () => Promise.resolve(opts.data);
  await plugin.onload();

  const teardown = async (): Promise<void> => {
    for (const id of timers) clearInterval(id);
    (globalThis as { window?: unknown }).window = prevWindow;
    if (prevConfigDir === undefined) delete process.env.AGENTAGE_CONFIG_DIR;
    else process.env.AGENTAGE_CONFIG_DIR = prevConfigDir;
    if (prevSiteFqdn === undefined) delete process.env.AGENTAGE_SITE_FQDN;
    else process.env.AGENTAGE_SITE_FQDN = prevSiteFqdn;
    requestUrlMock.mockReset();
    await fs.rm(configDir, { recursive: true, force: true });
  };

  return {
    plugin,
    vault,
    router,
    platform,
    secrets,
    configDir,
    openedUrls,
    teardown,
  };
}

// Sign in as a user does: click Sign in, then save a good memory token.
export async function signIn(h: Handles): Promise<void> {
  h.plugin.openSignIn();
  const ok = await (h.plugin as unknown as { saveToken(t: string): Promise<boolean> }).saveToken(
    GOOD_TOKEN
  );
  if (!ok) throw new Error('token sign-in failed');
}
