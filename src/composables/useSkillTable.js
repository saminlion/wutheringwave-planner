import { computed } from 'vue';
import { useLocale } from '@/composables/useLocale';
import { buildSkillRows, applySkillChange } from '@/services/skillLayout';

/**
 * SkillTable groups for the dialogs whose settings are `activeSkills` / `passiveSkills` maps
 * (WW, NTE, Silver Palace). Names come from `skill.<gameId>.<model_value>` (base locales, or the
 * sheet's UI_i18n tab, which wins) and fall back to the config label.
 */
export function useSkillTable(props, { gameId, maxActive, title, onChange }) {
  const { tUI } = useLocale();
  const tr = (key, fallback) => { const v = tUI(key); return v === key ? fallback : v; };

  const skillGroups = computed(() => {
    const { rows, hasNodeColumn } = buildSkillRows({
      activeSkills: props.activeSkills || [],
      passiveSkills: props.passiveSkills || [],
      settings: props.settings,
      label: (e) => tr(`skill.${gameId}.${e.model_value}`, e.label),
      text: (key) => tr(key, ''),
      tags: {
        level: tr('skilltable.tag.level', 'Lv'),
        nodes: tr('skilltable.col.nodes', 'Nodes'),
        unlock: tr('skilltable.col.unlock', 'Unlock'),
      },
      maxActive,
    });
    const cols = [tr('skilltable.col.level', 'Level')];
    if (hasNodeColumn) cols.push(tr('skilltable.col.nodes', 'Nodes'));
    return [{ id: 'skills', title: tr(title.key, title.fallback), cols, rows }];
  });

  const onSkillChange = (key, pair) => {
    applySkillChange(props.settings, key, pair);
    onChange();
  };

  return { skillGroups, onSkillChange };
}
