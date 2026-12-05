import { describe, expect, it } from 'vitest';
import { memoryToVaultInfo, parseMemoryList } from './memory-list';

describe('platform memory list', () => {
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

  it('reads files and folders of one row', () => {
    expect(memoryToVaultInfo({ name: 'x', files: 9, folders: 2 })).toMatchObject({
      files: 9,
      folders: 2,
    });
  });

  it.each([
    null,
    {},
    { data: null },
    { data: { memories: 'no' } },
    { data: [{ name: 'old' }] },
    'text',
  ])('gives an empty list for %j', (body) => expect(parseMemoryList(body)).toEqual([]));

  it('drops rows without a name', () => {
    expect(parseMemoryList({ data: { memories: [{ files: 1 }, null, { name: 'ok' }] } })).toEqual([
      { name: 'ok', files: 0, folders: 0, updated: null, empty: true },
    ]);
  });
});
