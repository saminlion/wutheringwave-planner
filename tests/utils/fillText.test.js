import { describe, it, expect } from 'vitest';
import { fillText } from '@/utils/fillText';
import en from '@/locales/en.json';
import ko from '@/locales/ko.json';

describe('fillText — a count and its word', () => {
  it.each([
    ['~{n} {n:day|days}', 1, '~1 day'], ['~{n} {n:day|days}', '1', '~1 day'], ['~{n} {n:day|days}', 34, '~34 days'], ['{n} {n:run|runs}', 0, '0 runs'],
    ['Every {n:day|{n} days}', 1, 'Every day'], ['Every {n:day|{n} days}', 16, 'Every 16 days'], ['{n} {n:run|runs}', '1,021', '1,021 runs'],
    ['{n}회', 1, '1회'],
  ])('%s with %s → %s', (text, n, out) => expect(fillText(text, { n })).toBe(out));

  it('several values, one of them a name with a dollar sign in it', () => {
    expect(fillText('Completed {name} (used {n} {n:kind|kinds})', { name: '$& Co', n: 1 })).toBe('Completed $& Co (used 1 kind)');
  });

  it('every English text with a count can say "1"', () => {
    // these never hold a 1: a card used by every goal says so from two goals on, the log keeps 200, and a game has many kinds
    const many = ['planner.users.all_goals', 'planner.users.all_characters', 'planner.users.all_weapons', 'planner.log.note', 'inventory.summary.owned'];
    const only = Object.entries(en.ui).filter(([k, v]) => !many.includes(k) && /\{n\}( (?!from)[a-z]+)? [a-z]+s\b/.test(v.replace(/\{n:[^|}]*\|(?:[^{}]|\{n\})*\}/g, ''))).map(([k, v]) => `${k}: ${v}`);
    expect(only).toEqual([]);
  });

  it('no text tells the player to edit the sheet or run a sync', () => {
    [en, ko].forEach(({ ui }) => expect(Object.values(ui).filter((v) => /google sheet|"Events"|data sync|데이터 동기화를 실행/i.test(v))).toEqual([]));
  });
});
