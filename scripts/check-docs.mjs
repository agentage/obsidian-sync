#!/usr/bin/env node
// Store-disclosure guard: README must carry the required network/privacy/ToS
// disclosures with the correct hosts. Prose accuracy is a human read; this only
// asserts the load-bearing strings are present (and the wrong host is absent).
import { readFileSync } from 'node:fs';

const readme = readFileSync('README.md', 'utf8');

const required = [
  'platform.agentage.io', // the host the plugin syncs with
  'agentage.io/privacy',
  'agentage.io/terms',
  'isomorphic-git', // third-party attribution (MIT)
  'No calls until you act', // honest disclosure of the no-network-on-load gate
];
// Hosts the shipped build never contacts must not be advertised (README⇄build
// parity): the old wrong host, the internal dev host (scrubbed pre-public),
// the dead connect and schema URLs, and the old hosts.
const forbidden = [
  'mcp.agentage.io',
  'dev.agentage.io',
  'agentage.io/connect',
  'sync.agentage.io',
  'api.agentage.io',
  'dashboard.agentage.io',
  'auth.agentage.io',
  'memory.agentage.io/schema',
];

const missing = required.filter((s) => !readme.includes(s));
const present = forbidden.filter((s) => readme.includes(s));

if (missing.length || present.length) {
  if (missing.length)
    console.error(`✖ README missing required disclosure(s): ${missing.join(', ')}`);
  if (present.length) console.error(`✖ README contains forbidden string(s): ${present.join(', ')}`);
  process.exit(1);
}
console.log('✓ README discloses the sync host + privacy + terms + attribution; no forbidden host');
