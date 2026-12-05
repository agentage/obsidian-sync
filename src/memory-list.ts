// Map the platform memory list body, `data: {memories: [{name, files, folders, updated}]}`,
// to VaultInfo.
import type { VaultInfo } from './settings';

export const memoryToVaultInfo = (m: unknown): VaultInfo | null => {
  if (!m || typeof m !== 'object' || typeof (m as { name?: unknown }).name !== 'string')
    return null;
  const o = m as Record<string, unknown>;
  const files = Number(o.files) || 0;
  return {
    name: o.name as string,
    files,
    folders: Number(o.folders) || 0,
    updated: typeof o.updated === 'string' ? o.updated : null,
    empty: files === 0,
  };
};

export const parseMemoryList = (body: unknown): VaultInfo[] => {
  const data = (body as { data?: unknown } | null)?.data;
  const rows = (data as { memories?: unknown } | null)?.memories;
  return Array.isArray(rows)
    ? rows.map(memoryToVaultInfo).filter((v): v is VaultInfo => v !== null)
    : [];
};
