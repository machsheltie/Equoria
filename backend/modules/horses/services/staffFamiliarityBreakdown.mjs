/**
 * The lines a stored familiarity day may give back when it is read (split out of
 * staffFamiliarityService.mjs, Equoria-prcv0). Pure: no database. A line the rules add
 * needs its key here, or it vanishes on reading and the rest no longer add up to the gain.
 */

const breakdownKeys = new Set([
  'timeTogether',
  'insecureFirstDays',
  'personalityMatch',
  'personalityClash',
  'excitable', // Equoria-p0jtz: an active Excitable horse with an Energetic groom.
  'brave', // Equoria-s5zpx: an active Brave horse with an Energetic groom or a Daring rider.
  'skittish', // Equoria-y1tql: Skittish with an Energetic or Patient groom or a Daring rider.
  // Equoria-dmuf0: an active Confident horse takes one point off a staff-personality clash.
  'confident',
  'affectionate',
  // Equoria-rqyh2: an active Playful foal's enrichment day with its groom.
  'playful',
  'adaptable',
  'resilient',
  'aloof',
  'fearful', // Equoria-04snf: an active Fearful horse's still-clashing groom day, capped at +1.
  'dailyLimit',
  'competitor', // Equoria-prcv0: the owner's Competitor job (rider and trainer pairs).
]);

/** A stored breakdown, reduced to the known lines and their three fields. */
export function storedBreakdown(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter(
      entry =>
        entry !== null &&
        typeof entry === 'object' &&
        breakdownKeys.has(entry.key) &&
        typeof entry.label === 'string' &&
        Number.isInteger(entry.points),
    )
    .map(entry => ({ key: entry.key, label: entry.label, points: entry.points }));
}
