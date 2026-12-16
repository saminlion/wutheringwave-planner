/**
 * Silver Palace tiered materials for synthesis.
 *
 * Confirmed (2026-12-17): common (enemy drops) and forgery (Identity books) both
 * craft upwards at 3:1. There is no decomposition — a higher tier never turns
 * back into lower ones (`supportsDecomposition: false` in config.js).
 *
 * Keys MUST equal the materials.json `SubCategory`; tiers equal each material's
 * `tier`. game_ids are copied from materials.json — data-integrity.test.js checks
 * every id, and that no tiered material is left out.
 */
export const tieredMaterials = {
  // ========== COMMON (enemy drops) — 3:1 ==========
  metal_blooded_claw: {
    1: {
      name: 'crude_metal_blooded_claw',
      game_id: 3110010001,
      synthesizable: { to: 2, count: 3 },
    },
    2: {
      name: 'intact_metal_blooded_claw',
      game_id: 3110010002,
      synthesizable: { to: 3, count: 3 },
    },
    3: {
      name: 'rare_metal_blooded_claw',
      game_id: 3110010003,
      synthesizable: { to: 4, count: 3 },
    },
    4: {
      name: 'heirloom_metal_blooded_claw',
      game_id: 3110010004,
    },
  },
  maid_nameplate: {
    1: {
      name: 'intern_maid_nameplate',
      game_id: 3110020001,
      synthesizable: { to: 2, count: 3 },
    },
    2: {
      name: 'official_maid_nameplate',
      game_id: 3110020002,
      synthesizable: { to: 3, count: 3 },
    },
    3: {
      name: 'royal_maid_nameplate_4_',
      game_id: 3110020003,
      synthesizable: { to: 4, count: 3 },
    },
    4: {
      name: 'royal_maid_nameplate_5_',
      game_id: 3110020004,
    },
  },
  signal_receiver: {
    1: {
      name: 'broken_signal_receiver',
      game_id: 3110030001,
      synthesizable: { to: 2, count: 3 },
    },
    2: {
      name: 'intact_signal_receiver',
      game_id: 3110030002,
      synthesizable: { to: 3, count: 3 },
    },
    3: {
      name: 'special_signal_receiver',
      game_id: 3110030003,
      synthesizable: { to: 4, count: 3 },
    },
    4: {
      name: 'customised_signal_receiver',
      game_id: 3110030004,
    },
  },
  chains: {
    1: {
      name: 'old_chains',
      game_id: 3110040001,
      synthesizable: { to: 2, count: 3 },
    },
    2: {
      name: 'mass_produced_chains',
      game_id: 3110040002,
      synthesizable: { to: 3, count: 3 },
    },
    3: {
      name: 'artificed_chains_4_',
      game_id: 3110040003,
      synthesizable: { to: 4, count: 3 },
    },
    4: {
      name: 'artificed_chains_5_',
      game_id: 3110040004,
    },
  },
  power_core: {
    1: {
      name: 'damaged_power_core',
      game_id: 3110050001,
      synthesizable: { to: 2, count: 3 },
    },
    2: {
      name: 'short_circuited_power_core',
      game_id: 3110050002,
      synthesizable: { to: 3, count: 3 },
    },
    3: {
      name: 'complete_power_core',
      game_id: 3110050003,
      synthesizable: { to: 4, count: 3 },
    },
    4: {
      name: 'custom_power_core',
      game_id: 3110050004,
    },
  },
  // ========== FORGERY (Identity books) — 3:1 ==========
  hero: {
    1: {
      name: 'heros_instinct',
      game_id: 3120010001,
      synthesizable: { to: 2, count: 3 },
    },
    2: {
      name: 'heros_insight',
      game_id: 3120010002,
      synthesizable: { to: 3, count: 3 },
    },
    3: {
      name: 'heros_challenge',
      game_id: 3120010003,
      synthesizable: { to: 4, count: 3 },
    },
    4: {
      name: 'heros_legacy',
      game_id: 3120010004,
    },
  },
  guardian: {
    1: {
      name: 'guardians_instinct',
      game_id: 3120020001,
      synthesizable: { to: 2, count: 3 },
    },
    2: {
      name: 'guardians_insight',
      game_id: 3120020002,
      synthesizable: { to: 3, count: 3 },
    },
    3: {
      name: 'guardians_challenge',
      game_id: 3120020003,
      synthesizable: { to: 4, count: 3 },
    },
    4: {
      name: 'guardians_legacy',
      game_id: 3120020004,
    },
  },
  outlaw: {
    1: {
      name: 'outlaws_instinct',
      game_id: 3120030001,
      synthesizable: { to: 2, count: 3 },
    },
    2: {
      name: 'outlaws_insight',
      game_id: 3120030002,
      synthesizable: { to: 3, count: 3 },
    },
    3: {
      name: 'outlaws_challenge',
      game_id: 3120030003,
      synthesizable: { to: 4, count: 3 },
    },
    4: {
      name: 'outlaws_legacy',
      game_id: 3120030004,
    },
  },
  victim: {
    1: {
      name: 'victims_instinct',
      game_id: 3120040001,
      synthesizable: { to: 2, count: 3 },
    },
    2: {
      name: 'victims_insight',
      game_id: 3120040002,
      synthesizable: { to: 3, count: 3 },
    },
    3: {
      name: 'victims_challenge',
      game_id: 3120040003,
      synthesizable: { to: 4, count: 3 },
    },
    4: {
      name: 'victims_legacy',
      game_id: 3120040004,
    },
  },
  saviour: {
    1: {
      name: 'saviours_instinct',
      game_id: 3120050001,
      synthesizable: { to: 2, count: 3 },
    },
    2: {
      name: 'saviours_insight',
      game_id: 3120050002,
      synthesizable: { to: 3, count: 3 },
    },
    3: {
      name: 'saviours_challenge',
      game_id: 3120050003,
      synthesizable: { to: 4, count: 3 },
    },
    4: {
      name: 'saviours_legacy',
      game_id: 3120050004,
    },
  },
  witness: {
    1: {
      name: 'witnesss_instinct',
      game_id: 3120060001,
      synthesizable: { to: 2, count: 3 },
    },
    2: {
      name: 'witnesss_insight',
      game_id: 3120060002,
      synthesizable: { to: 3, count: 3 },
    },
    3: {
      name: 'witnesss_challenge',
      game_id: 3120060003,
      synthesizable: { to: 4, count: 3 },
    },
    4: {
      name: 'witnesss_legacy',
      game_id: 3120060004,
    },
  },
};

export const tieredMaterialsByGameId = Object.entries(tieredMaterials).reduce(
  (acc, [categoryName, tiers]) => {
    for (const [, tierInfo] of Object.entries(tiers)) {
      if (tierInfo?.game_id) {
        acc[tierInfo.game_id] = {
          category: categoryName,
          ...tierInfo,
        };
      }
    }
    return acc;
  },
  {},
);
