/**
 * The port a steward's horse lookup reads a horse's trait view through (Equoria-z4v77.5).
 *
 * What a viewer may see of a horse's traits (revealed ones, plus hidden ones for the Owner
 * only) is the traits module's rule. The traits module imports the staff barrel, so staff
 * cannot import traits without a module cycle. The app layer hands the staff module the
 * rule once at start-up: backend/app/routers.mjs calls registerHorseTraitView (as it does
 * for contentRulesPort.mjs and payrollReplayPort.mjs).
 */

let traitView = null;

/**
 * @param {(modifiers: unknown, options: { includeHidden: boolean }) => unknown} publicTraitModifiers
 */
export function registerHorseTraitView(publicTraitModifiers) {
  traitView = publicTraitModifiers;
}

/** A horse's trait modifiers as the viewer may see them; throws when not registered. */
export function horseTraitView(modifiers, options) {
  if (!traitView) {
    throw new Error('The horse trait view was not registered at start-up');
  }
  return traitView(modifiers, options);
}
