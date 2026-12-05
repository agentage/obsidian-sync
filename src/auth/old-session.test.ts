import { describe, expect, it } from 'vitest';
import { dropOldSession, OLD_SESSION_SECRETS } from './old-session';

const store = (seed: Record<string, string>) => {
  const map = new Map(Object.entries(seed));
  return {
    map,
    get: (id: string) => map.get(id) ?? null,
    set: (id: string, v: string) => void map.set(id, v),
  };
};

describe('dropOldSession', () => {
  it('blanks every old session secret and reports it was held', () => {
    const s = store(Object.fromEntries(OLD_SESSION_SECRETS.map((id) => [id, 'x'])));
    expect(dropOldSession(s)).toBe(true);
    for (const id of OLD_SESSION_SECRETS) expect(s.map.get(id)).toBe('');
  });

  it('changes nothing when no old session is held', () => {
    const s = store({ 'agentage-memory-token': 'keep' });
    expect(dropOldSession(s)).toBe(false);
    expect([...s.map.entries()]).toEqual([['agentage-memory-token', 'keep']]);
  });
});
