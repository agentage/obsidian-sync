// Map the memory list body of either layout to VaultInfo. Old: `data: [{name, entries,
// folderCount, updated}]`. Platform: `data: {memories: [{name, files, folders, updated}]}`.
import type { VaultInfo } from './settings';

const countOf = (o: Record<string, unknown>, old: string, now: string): number =>
  Number(old in o ? o[old] : o[now]) || 0;

export const memoryToVaultInfo = (m: unknown): VaultInfo | null => {
  if (!m || typeof m !== 'object' || typeof (m as { name?: unknown }).name !== 'string')
    return null;
  const o = m as Record<string, unknown>;
  const files = countOf(o, 'entries', 'files');
  return {
    name: o.name as string,
    files,
    folders: countOf(o, 'folderCount', 'folders'),
    updated: typeof o.updated === 'string' ? o.updated : null,
    empty: files === 0,
  };
};

export const parseMemoryList = (body: unknown): VaultInfo[] => {
  const data = (body as { data?: unknown } | null)?.data;
  const rows = Array.isArray(data) ? data : (data as { memories?: unknown } | null)?.memories;
  return Array.isArray(rows)
    ? rows.map(memoryToVaultInfo).filter((v): v is VaultInfo => v !== null)
    : [];
};
