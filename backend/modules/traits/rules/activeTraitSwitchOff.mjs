/**
 * activeTraitSwitchOff.mjs (Equoria-r9t0h)
 *
 * Insecure: Confident on the same horse can switch it off before 3 (owner ruling 2026-12-07,
 * Q-DESK-513 A). That Confident switches it off with no roll of its own is the bead's design
 * (Equoria-r9t0h), not part of the ruling. The reveal engine
 * (services/traitRevealEngine.mjs) calls this at the end of each day of life, after the day's
 * own rolls, with the settings' activeTraitSwitchOff (config/traitRevealSettings.mjs).
 *
 * On a day of life up to the rule's last day (before age 3) that ends with the rule's
 * `byTrait` active, an active listed trait becomes dormant with no roll: revealed and carried,
 * never hidden or removed. A trait reactivated earlier the same day is put back as it was (no
 * change reported); one revealed from hidden the same day is reported revealed, then switched
 * off. A hidden or dormant `byTrait` does nothing, a hidden listed trait stays hidden, and an
 * unknown day of life is not before age 3. Pure: no I/O.
 */

/** A trait is active when it is revealed (positive / negative) and not hidden or dormant. */
const isActiveIn = (traits, trait) =>
  (traits.positive.includes(trait) || traits.negative.includes(trait)) &&
  !traits.hidden.includes(trait) &&
  !traits.dormant.includes(trait);

/**
 * Apply the active-trait switch-off rules to one finished day. Mutates `next` and `changes`.
 * @param {{positive:string[], negative:string[], hidden:string[], dormant:string[]}} next -
 *   the day's resulting trait arrays
 * @param {Array<{trait:string, change:string, polarity:string}>} changes - the day's changes
 * @param {{dayOfLife?:number}} day
 * @param {Record<string, {byTrait:string, lastDayOfLife:number}>|undefined} rules -
 *   settings.activeTraitSwitchOff, keyed by the trait switched off
 * @param {Map<string, {polarity:'positive'|'negative'}>} ruled - the engine's ruled traits
 */
export function applyActiveTraitSwitchOff(next, changes, day, rules, ruled) {
  for (const [trait, rule] of Object.entries(rules ?? {})) {
    const polarity = ruled.get(trait)?.polarity;
    if (
      !polarity ||
      !Number.isInteger(day.dayOfLife) ||
      day.dayOfLife > rule.lastDayOfLife ||
      !isActiveIn(next, rule.byTrait) ||
      !isActiveIn(next, trait)
    ) {
      continue;
    }
    next.positive = next.positive.filter(t => t !== trait);
    next.negative = next.negative.filter(t => t !== trait);
    next.dormant.push(trait);
    const reactivated = changes.findIndex(c => c.trait === trait && c.change === 'reactivated');
    if (reactivated >= 0) {
      changes.splice(reactivated, 1);
    } else {
      changes.push({ trait, change: 'switchedOff', polarity });
    }
  }
}
