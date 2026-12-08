/**
 * The authored name of each piece of tack a horse wears (Equoria-67wi8).
 *
 * Horse.tack stores item ids ("show-halter"); players never see a code name
 * (owner ruling 2026-10-23). A worn item is either a tack catalogue item
 * (economy, legacy aliases included) or a Leathersmith item, named by the
 * recipe that made it (crafting): the same two sources show scoring reads
 * (competition/rules/tackScoring.mjs). An id neither knows is left out, so
 * the client shows its own authored fallback rather than the id.
 */

import { allTackItems } from '../../economy/index.mjs';
import { craftingRecipes } from '../../crafting/index.mjs';

/**
 * @param {string} itemId
 * @returns {string|undefined}
 */
function authoredTackName(itemId) {
  return (
    allTackItems().find(item => item.id === itemId)?.name ??
    craftingRecipes.find(recipe => recipe.result === itemId)?.resultName
  );
}

/**
 * Slot -> authored name for every slot holding a known item id. The
 * decorations list and any non-string value are skipped.
 *
 * @param {unknown} tack - Horse.tack (JSONB).
 * @returns {Record<string, string>}
 */
export function equippedTackNames(tack) {
  if (tack === null || typeof tack !== 'object' || Array.isArray(tack)) {
    return {};
  }
  const names = {};
  for (const [slot, itemId] of Object.entries(tack)) {
    if (typeof itemId !== 'string') {
      continue;
    }
    const name = authoredTackName(itemId);
    if (name) {
      names[slot] = name;
    }
  }
  return names;
}
