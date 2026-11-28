import { describe, expect, it } from 'vitest';
import { memoryToVaultInfo, parseMemoryList } from './memory-list';

describe('memory list of both layouts', () => {
  it('maps the old body: data[] with entries and folderCount', () => {
    const body = { data: [{ name: 'work', entries: 12, folderCount: 3, updated: '2026-07-08' }] };
    expect(parseMemoryList(body)).toEqual([
      { name: 'work', files: 12, folders: 3, updated: '2026-07-08', empty: false },
    ]);
  });

  it('maps the platform body: data.memories[] with files and folders', () => {
    const body = {
      success: true,
      data: {
        memories: [
          { name: 'work', files: 4, folders: 1, sizeBytes: 9, updated: '2026-11-28', version: 'a' },
          { name: 'blank', files: 0, folders: 0, sizeBytes: 0, updated: null, version: null },
        ],
      },
    };
    expect(parseMemoryList(body)).toEqual([
      { name: 'work', files: 4, folders: 1, updated: '2026-11-28', empty: false },
      { name: 'blank', files: 0, folders: 0, updated: null, empty: true },
    ]);
  });

  it('prefers the old field when a row has both', () => {
    expect(memoryToVaultInfo({ name: 'x', entries: 2, files: 9 })?.files).toBe(2);
  });

  it.each([null, {}, { data: null }, { data: { memories: 'no' } }, 'text'])(
    'gives an empty list for %j',
    (body) => expect(parseMemoryList(body)).toEqual([])
  );

  it('drops rows without a name', () => {
    expect(parseMemoryList({ data: [{ entries: 1 }, null, { name: 'ok' }] })).toEqual([
      { name: 'ok', files: 0, folders: 0, updated: null, empty: true },
    ]);
  });
});
