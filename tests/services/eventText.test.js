import { describe, it, expect } from 'vitest';
import { eventCategory } from '../../scripts/lib/eventCategory.js';
import { createEventText } from '@/services/eventText';
import ko from '@/locales/ko.json';

describe('eventCategory — the Events tab’s own words for a banner', () => {
  it.each(['banner', 'Banner', 'Character Banner', 'Weapon Banner', 'Kay Banner', ' 배너 ', '캐릭터 배너'])('%s → banner', (cell) => {
    expect(eventCategory(cell)).toBe('banner');
  });
  it.each(['', null, undefined, 'event', 'Login', 'Web Event'])('%s → event', (cell) => {
    expect(eventCategory(cell)).toBe('event');
  });
});

describe('createEventText — an event without a translation of its own', () => {
  const tUI = (k) => ko.ui[k] ?? k;
  const text = createEventText({
    tUI,
    named: [
      { items: { a: { game_id: '1', display_name: 'Sanhua' } }, t: () => '산화' },
      { items: { b: { game_id: '2', display_name: "Nightmare's Desire" } }, t: () => '악몽의 욕망' },
    ],
  });
  it('a weapon banner is named like its weapon', () => {
    expect(text.name("Nightmare's Desire")).toBe('악몽의 욕망');
    expect(text.name('Back to Solaris')).toBeNull();
  });
  it.each([
    ['Event', '이벤트'], ['LoginEvent', '출석 이벤트'], ['Web Event', '웹 이벤트'], ['Weapon Banner Event', '무기 배너'],
    ['Sanhua Banner', '산화 배너'], ['Sanhua Ark Banner', '산화 아크 배너'],
    ['Nitsa Banner', 'Nitsa 배너'], // spelt differently from the Characters tab: the name stays
    ["Log-in during the event's duration for pulls and additional rewards!", '이벤트 기간에 접속하면 뽑기권과 추가 보상을 받습니다'],
  ])('%s → %s', (english, korean) => { expect(text.description(english)).toBe(korean); });
  it.each(['', null, 'Solve the mystery surrounding a doctor’s clinic', 'Draw from the Starlight Gleaning event banner for a chance'])('%s stays the sheet’s', (s) => {
    expect(text.description(s)).toBeNull();
  });
});
