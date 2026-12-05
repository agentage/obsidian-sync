#!/usr/bin/env node
// Regression guard: the wrong host, the old hosts and the dead connect and schema URLs
// must never reappear.
// The MCP host is `memory.agentage.io`; the git sync host is `platform.agentage.io`.
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const FORBIDDEN = [
  'mcp.agentage.io',
  'agentage.io/connect',
  'memory.agentage.io/schema',
  'sync.agentage.io',
  'api.agentage.io',
  'dashboard.agentage.io',
];
const files = execSync(
  'git ls-files src manifest.json README.md CLAUDE.md versions.json package.json',
  {
    encoding: 'utf8',
  }
)
  .split('\n')
  .filter(Boolean);

const hits = [];
for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (FORBIDDEN.some((f) => line.includes(f))) hits.push(`${file}:${i + 1}: ${line.trim()}`);
  });
}

if (hits.length) {
  console.error(`✖ forbidden host or URL found (${FORBIDDEN.join(', ')}):`);
  for (const h of hits) console.error(`  ${h}`);
  process.exit(1);
}
console.log(`✓ no ${FORBIDDEN.join(', ')} in tracked source/docs`);
