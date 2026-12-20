 import SynthesisEngine from './synthesis';
import logger from '@/utils/logger';

/**
 * ?      : ?   ?  /    ?  ?  ?   ?  ?           ?
 *                ?       ?     ?   ?  ?   ?  ?      ?  .
 */
export class MaterialCalculator {
  constructor(gameConfig = {}) {
    this.logger = gameConfig.logger ?? logger;
    const synthesisConfig = gameConfig.materials?.synthesis ?? {};
    this.synthesis = gameConfig.synthesisEngine ?? new SynthesisEngine(synthesisConfig);
    this.materialDatabase = gameConfig.materials?.database;
  }

  /**
   * ?      : ?       ?                ?  .
   */
  calculate(inventory, tieredMaterials, shortages) {
    this.logger.debug?.('    ?  ?  ', inventory);
    this.logger.debug?.('         ', shortages);

    const forwardResult = this.synthesis.forward(
      inventory,
      tieredMaterials,
      shortages,
      this.materialDatabase,
    );

    /**
     * Cross-subcategory recipes make forward synthesis discover extra ingredient
     * demand that was not in the original shortages. Carry that forward so those
     * ingredients show up as real needs instead of silently vanishing.
     * synthesisResults tell a game without decomposition how much of each tier
     * was crafted in this plan, which is all backward() may send back down.
     */
    const backwardResult = this.synthesis.backward(
      forwardResult.updatedInventory,
      tieredMaterials,
      forwardResult.effectiveShortages ?? shortages,
      forwardResult.synthesisResults,
    );
    const { finalNeeds, decomposedConsumed, decomposedGained } = backwardResult;

    const synthesizedPerGameId = this._extractSynthesized(forwardResult);
    const rawNeeds = this._extractRawNeeds(forwardResult);

    this.logger.debug?.('   ?        ', finalNeeds);
    this.logger.debug?.('?   ?   ?  ', synthesizedPerGameId);

    return {
      final_inventory: forwardResult.updatedInventory,
      synthesis_results: forwardResult.synthesisResults,
      final_needs: finalNeeds,
      synthesized_per_game_id: synthesizedPerGameId,
      decomposed_consumed_per_game_id: decomposedConsumed,
      decomposed_gained_per_game_id: decomposedGained,
      raw_needs: rawNeeds,
    };
  }

  /**
   * ?      : ?   ?       ?       
   */
  merge(...materialSources) {
    const merged = {};
    materialSources.forEach((source) => {
      Object.entries(source || {}).forEach(([material, amount]) => {
        merged[material] = (merged[material] || 0) + amount;
      });
    });
    return merged;
  }

  /**
   * ?      : ?   ?   game_id       ?   
   */
  _extractSynthesized(forwardResult) {
    const synthesizedPerGameId = {};
    Object.entries(forwardResult.synthesisResults || {}).forEach(([gameId, { synthesized }]) => {
      synthesizedPerGameId[gameId] = synthesized;
    });
    return synthesizedPerGameId;
  }

  /**
   * ?      : ?   ?      game_id       ?  ?  .
   */
  _extractRawNeeds(forwardResult) {
    const rawNeeds = {};
    Object.entries(forwardResult.rawNeedResults || {}).forEach(([gameId, { rawNeed }]) => {
      rawNeeds[gameId] = rawNeed;
    });
    return rawNeeds;
  }
}

export default MaterialCalculator;
