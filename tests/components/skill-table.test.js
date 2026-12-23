import { readFileSync } from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { reactive, nextTick } from 'vue';

/**
 * The skills tab follows each game's skill screen (mockups LocalOnly/mockups/10a–10d): one row per
 * skill in game order, what hangs off the skill on the same row. Runs on the real configs and the
 * real Korean labels, and checks the settings each row writes (the engine reads them unchanged).
 */
const { store } = vi.hoisted(() => ({ store: { formFields: {} } }));
vi.mock('@/composables/useLocale', async () => {
  const { ui } = (await import('@/locales/ko.json')).default;
  return { useLocale: () => ({ tUI: (k) => ui[k] ?? k, tCharacter: (_i, n) => n, tMaterial: (_i, n) => n }) };
});
vi.mock('@/store/game', () => ({ useGameStore: () => ({ formFields: store.formFields, currentGame: { config: {} } }) }));
vi.mock('@/services/materialHelper/character', () => ({
  calculateLevelMaterials: () => ({}), calculateSkillMaterials: () => ({}), calculatePassiveMaterials: () => ({}),
}));
vi.mock('@/services/materialHelper/dbUtils', () => ({ getMaterialFieldById: () => null, getMaterialIcon: () => null }));

import ww from '@/games/wutheringwave/config.js';
import sp from '@/games/silverpalace/config.js';
import nte from '@/games/nte/config.js';
import ef from '@/games/endfield/config.js';
import efCharacters from '@/games/endfield/data/character.json';
import SkillTable from '@/components/common/SkillTable.vue';
import WWDialog from '@/games/wutheringwave/components/CharacterDialog.vue';
import SPDialog from '@/games/silverpalace/components/CharacterDialog.vue';
import NTEDialog from '@/games/nte/components/CharacterDialog.vue';
import EFDialog from '@/games/endfield/components/CharacterDialog.vue';
import { buildSkillRows, applySkillChange } from '@/services/skillLayout';
import { completedSettings } from '@/composables/usePlannerModel';

const levelItems = [{ value: '1', label: '1' }, { value: '90', label: '90' }];
const tags = { level: 'Lv', nodes: 'N', unlock: 'U' };
const rowsOf = (cfg, settings = {}) => buildSkillRows({
  activeSkills: cfg.formFields.characterActiveSkills, passiveSkills: cfg.formFields.characterPassiveSkills,
  settings, label: (e) => e.model_value, tags, maxActive: 10,
}).rows;

const open = async (Dialog, cfg, settings, extra = {}) => {
  const w = mount(Dialog, {
    props: {
      visible: true, character: { game_id: 'c', display_name: 'C', ...extra.character }, settings, levelItems,
      activeSkills: cfg.formFields.characterActiveSkills, passiveSkills: cfg.formFields.characterPassiveSkills,
    },
  });
  await w.findAll('.tab-btn')[1].trigger('click');
  return w;
};
const names = (w) => w.findAll('.skt-nmt').map((n) => n.text());
const cellOf = (w, key) => w.find(`[data-cell="${key}"]`);
const options = (w, key) => cellOf(w, key).find('select').findAll('option');
const pick = async (w, key, which, value) => {
  const sel = cellOf(w, key).findAll('select')[which === 'current' ? 0 : 1];
  sel.element.value = String(value);
  await sel.trigger('change');
};

describe('skill rows from the game configs', () => {
  it('WW: five columns in game order, each with its two nodes; Forte Circuit carries the inherent skills', () => {
    const rows = rowsOf(ww);
    expect(rows.map((r) => r.id)).toEqual(['primary_attack', 'special_ability', 'enhanced_mode', 'ultimate_move', 'support_skill']);
    expect(rows.map((r) => r.cells.map((c) => c.key))).toEqual([
      ['a|primary_attack', 'p|bonus_stat_1'], ['a|special_ability', 'p|bonus_stat_2'], ['a|enhanced_mode', 'p|passive_ability'],
      ['a|ultimate_move', 'p|bonus_stat_3'], ['a|support_skill', 'p|bonus_stat_4'],
    ]);
    rows.forEach((r) => expect(r.cells[1]).toMatchObject({ min: 0, max: 2, dots: true }));
  });

  it('Silver Palace: node chains 2·3·2·3·2 hold each of the twelve stat nodes exactly once', () => {
    const rows = rowsOf(sp);
    expect(rows.map((r) => r.id)).toEqual(['basic_attack', 'skill', 'ultimate', 'tactical_assault', 'passive_1']);
    const chains = rows.map((r) => r.cells.find((c) => c.key.startsWith('c|')));
    expect(chains.map((c) => c.max)).toEqual([2, 3, 2, 3, 2]);
    const nodes = chains.flatMap((c) => c.key.slice(2).split(','));
    expect(nodes.sort()).toEqual(Array.from({ length: 12 }, (_, i) => `passive_node_${i + 1}`).sort());
    expect(rows[4].cells[0]).toMatchObject({ key: 'p|passive_1', min: 0, max: 1 });
  });

  it('NTE: the two passives are rows under the support skill', () => {
    const rows = rowsOf(nte);
    expect(rows.map((r) => [r.id, !!r.child])).toEqual([
      ['normal_attack', false], ['byrail_skill', false], ['ultimate', false], ['support_skill', false], ['passive_1', true], ['passive_2', true],
    ]);
  });

  it('a config without layout fields still lists every skill and passive', () => {
    const rows = rowsOf({ formFields: { characterActiveSkills: [{ model_value: 'a' }], characterPassiveSkills: [{ model_value: 'p', min: 0, max: 2 }] } });
    expect(rows.map((r) => r.cells.map((c) => c.key))).toEqual([['a|a'], ['p|p']]);
  });

  it('a chain reads the unlocked count and writes the first n nodes', () => {
    const settings = { passiveSkills: {} };
    applySkillChange(settings, 'c|passive_node_2,passive_node_7,passive_node_11', { current: 1, target: 2 });
    expect(settings.passiveSkills).toEqual({
      passive_node_2_current_level: 1, passive_node_2_target_level: 1,
      passive_node_7_current_level: 0, passive_node_7_target_level: 1,
      passive_node_11_current_level: 0, passive_node_11_target_level: 0,
    });
    const skill = rowsOf(sp, settings).find((r) => r.id === 'skill').cells[1];
    expect([skill.current, skill.target]).toEqual([1, 2]);
  });
});

describe('SkillTable', () => {
  const groups = [{ id: 'g', title: 'G', cols: ['Lv'], rows: [{ id: 'r', label: 'R', cells: [{ key: 'k', tag: 'Lv', current: 3, target: 5, min: 1, max: 10 }] }] }];
  it('keeps current ≤ target: raising current drags target, lowering target drags current', async () => {
    const w = mount(SkillTable, { props: { groups } });
    await pick(w, 'k', 'current', 8);
    await pick(w, 'k', 'target', 2);
    expect(w.emitted('change')).toEqual([['k', { current: 8, target: 8 }], ['k', { current: 2, target: 2 }]]);
  });
  it('every select has a name (skill, column, current/target)', () => {
    const w = mount(SkillTable, { props: { groups } });
    expect(w.findAll('select').map((s) => s.attributes('aria-label'))).toEqual(['R Lv 현재', 'R Lv 목표']);
  });
});

describe('character dialogs', () => {
  it('WW: Korean game names in game order, a node change writes that column\'s bonus stat', async () => {
    const settings = reactive({ currentLevel: '1', targetLevel: '1', activeSkills: {}, passiveSkills: {} });
    const w = await open(WWDialog, ww, settings);
    expect(names(w)).toEqual(['기본 공격', '공명 스킬', '공명 회로', '공명 해방', '변주 스킬']);
    expect(w.text()).toContain('노드 = 고유 스킬 2개');
    await pick(w, 'p|bonus_stat_4', 'target', 2);
    expect(settings.passiveSkills).toMatchObject({ bonus_stat_4_current_level: 0, bonus_stat_4_target_level: 2 });
    expect(w.emitted('updateCharacter')).toHaveLength(1);
  });

  it('Silver Palace: the screenshot state (3/10, nodes 2/2 · 1/3 …) maps onto passive_node_N', async () => {
    const settings = reactive({ currentLevel: '1', targetLevel: '1', activeSkills: {}, passiveSkills: {} });
    const w = await open(SPDialog, sp, settings);
    expect(names(w)).toEqual(['일반 공격', '스킬', '필살기', '전술 돌격', '패시브']);
    await pick(w, 'c|passive_node_1,passive_node_6', 'current', 2);
    await pick(w, 'c|passive_node_2,passive_node_7,passive_node_11', 'current', 1);
    await pick(w, 'c|passive_node_2,passive_node_7,passive_node_11', 'target', 3);
    const p = settings.passiveSkills;
    expect([p.passive_node_1_current_level, p.passive_node_6_current_level]).toEqual([1, 1]);
    expect([p.passive_node_2_current_level, p.passive_node_7_current_level, p.passive_node_11_current_level]).toEqual([1, 0, 0]);
    expect([p.passive_node_2_target_level, p.passive_node_7_target_level, p.passive_node_11_target_level]).toEqual([1, 1, 1]);
    await nextTick();
    expect(cellOf(w, 'c|passive_node_2,passive_node_7,passive_node_11').findAll('.skt-dot').map((d) => d.classes()[1])).toEqual(['own', 'plan', 'plan']);
  });

  it('NTE: passives under the support skill write passive_1 / passive_2', async () => {
    const settings = reactive({ currentLevel: '1', targetLevel: '1', activeSkills: {}, passiveSkills: {} });
    const w = await open(NTEDialog, nte, settings);
    expect(names(w)).toEqual(['일반 공격', '바이레일 스킬', '울티메이트', '서포트 스킬', '패시브 1', '패시브 2']);
    await pick(w, 'p|passive_2', 'target', 1);
    expect(settings.passiveSkills).toMatchObject({ passive_2_current_level: 0, passive_2_target_level: 1 });
  });

  describe('Endfield', () => {
    const efOpen = async (key, settings) => {
      store.formFields = ef.formFields;
      return open(EFDialog, ef, settings, { character: efCharacters[key] });
    };
    const fresh = () => reactive({ ...ef.createCharacterInitialSettings(), currentLevel: '1', targetLevel: '1' });

    it('rank and mastery on one row; talent steps per character from the sheet (Camille 2+2, Ardelia 2+1)', async () => {
      const w = await efOpen('camille', fresh());
      expect(names(w)).toEqual(['일반 공격', '배틀 스킬', '연계 스킬', '궁극기', '재능 1', '재능 2', '기지 스킬 1', '기지 스킬 2', '능력치 강화']);
      expect(options(w, 'skill|basic_attack')).toHaveLength(9);
      expect(options(w, 'mastery|basic_attack')).toHaveLength(4);
      expect(options(w, 'special|talent_2')).toHaveLength(3);
      expect(options(w, 'baseSkill|base_skill_1').map((o) => o.text())).toEqual(['α', 'β', 'γ']);
      const a = await efOpen('ardelia', fresh());
      expect(options(a, 'special|talent_2')).toHaveLength(2);
    });

    it('attribute boosts 1 → 3 charge exactly attribute 2 and 3; MAX raises the target to 4; tab Complete leaves none to charge', async () => {
      const settings = fresh();
      const w = await efOpen('camille', settings);
      await pick(w, 'attributes|', 'target', 3);
      await pick(w, 'attributes|', 'current', 1);
      expect(settings.attributes).toEqual({ attribute_1: false, attribute_2: true, attribute_3: true, attribute_4: false });
      expect(settings.attributeLevel).toEqual({ current_level: 1, target_level: 3 });

      await w.find('.max-btn').trigger('click');
      expect(settings.attributeLevel).toEqual({ current_level: 1, target_level: 4 });
      expect(Object.values(settings.attributes)).toEqual([false, true, true, true]);

      await w.find('.complete-tab-btn').trigger('click');
      const { settingsUpdate } = w.emitted('completeTab')[0][0];
      expect(settingsUpdate.attributeLevel).toEqual({ current_level: 4, target_level: 4 });
      expect(Object.values(settingsUpdate.attributes)).toEqual([false, false, false, false]);
    });

    it('settings saved as checkboxes only (before attributeLevel) read as a range', async () => {
      const settings = fresh();
      settings.attributes = { attribute_1: false, attribute_2: true, attribute_3: true, attribute_4: true };
      const w = await efOpen('camille', settings);
      const [cur, tgt] = cellOf(w, 'attributes|').findAll('select').map((s) => s.element.value);
      expect([cur, tgt]).toEqual(['1', '4']);
    });

    it('a combat skill change writes skills[model] and keeps the other half of the row', async () => {
      const settings = fresh();
      const w = await efOpen('camille', settings);
      await pick(w, 'skill|combo_skill', 'target', 9);
      await pick(w, 'mastery|combo_skill', 'target', 3);
      expect(settings.skills.combo_skill).toEqual({ current_level: 1, target_level: 9, current_mastery: 0, target_mastery: 3 });
      await pick(w, 'baseSkill|base_skill_2', 'current', 1);
      expect(settings.baseSkill.base_skill_2).toEqual({ current_level: 1, target_level: 1 });
    });
  });
});

describe('goal Complete', () => {
  it('leaves no attribute to charge and moves attributeLevel up to its target', () => {
    const s = completedSettings('character', {
      currentLevel: '1', targetLevel: '90',
      attributes: { attribute_1: false, attribute_2: true }, attributeLevel: { current_level: 1, target_level: 2 },
    });
    expect(s.attributes).toEqual({ attribute_1: false, attribute_2: false });
    expect(s.attributeLevel).toEqual({ current_level: 2, target_level: 2 });
  });
});

describe('on a phone', () => {
  // (no layout here to measure, so the rules are read: a rule that puts something from the second column on
  // outranked the phone's "whole row" one, and Endfield's and NTE's skill names were crushed to a letter)
  it('every cell takes the whole row, a row’s only control too', () => {
    const css = readFileSync('src/components/common/SkillTable.vue', 'utf8').split('<style>')[1].replace(/\/\*[\s\S]*?\*\//g, '');
    const [wide, phone] = css.split('@container (max-width: 460px)');
    const placed = [...wide.matchAll(/([^{}]+)\{([^}]*grid-column:\s*2[^}]*)\}/g)].map((m) => m[1].trim());
    expect(placed).toContain('.skt-cell.only');
    const whole = [...phone.matchAll(/([^{}]+)\{([^}]*grid-column:\s*1 \/ -1[^}]*)\}/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()));
    placed.forEach((selector) => expect(whole).toContain(selector));
  });
});
