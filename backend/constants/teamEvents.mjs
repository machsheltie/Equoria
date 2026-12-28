/**
 * The two club team events (Q-DESK-1018, Q-DESK-1070): how each is decided, and its three
 * parts. One horse of the team rides each part, judged in that part's discipline. The events
 * are not competition disciplines themselves. The part keys are the ones the database accepts
 * (show_entries_team_check).
 */
const teamEvents = Object.freeze(
  [
    {
      discipline: 'Jousting',
      format: 'knockout',
      parts: [
        { key: 'charge', name: 'Charge', discipline: 'Racing' },
        { key: 'ring', name: 'Ring', discipline: 'Roping' },
        { key: 'turn', name: 'Turn', discipline: 'Reining' },
      ],
    },
    {
      discipline: 'Chariot Racing',
      format: 'relay',
      parts: [
        { key: 'firstLap', name: 'First Lap', discipline: 'Combined Driving' },
        { key: 'turningPosts', name: 'Turning Posts', discipline: 'Fine Harness' },
        { key: 'lastLap', name: 'Last Lap', discipline: 'Harness Racing' },
      ],
    },
  ].map(event => Object.freeze({ ...event, parts: Object.freeze(event.parts.map(Object.freeze)) })),
);

/**
 * The Show.showType of a team event. The scorer's own list (rules/disciplineRules showTypes)
 * leaves it out on purpose: a team's horses are scored one part at a time, as partShowOf.
 */
export const teamShowType = 'team';

/**
 * @param {string} discipline - a team show's discipline, 'Jousting' or 'Chariot Racing'
 * @returns {{ discipline: string, format: 'knockout'|'relay', parts: ReadonlyArray<{ key: string, name: string, discipline: string }> }}
 * @throws {Error} for any other name
 */
export function teamEventOf(discipline) {
  const event = teamEvents.find(e => e.discipline === discipline);
  if (!event) {
    throw new Error(`Not a team event: ${JSON.stringify(discipline)}`);
  }
  return event;
}

/**
 * The show as the horse riding one part meets it: a ridden show in that part's discipline.
 *
 * @param {{ discipline: string }} show - a team show
 * @param {string} part - the key of one of its event's parts
 * @returns {object} a copy of the show
 * @throws {Error} when the show is no team event, or the part is not one of its three
 */
export function partShowOf(show, part) {
  const found = teamEventOf(show.discipline).parts.find(p => p.key === part);
  if (!found) {
    throw new Error(`${JSON.stringify(part)} is not a part of ${show.discipline}`);
  }
  return { ...show, showType: 'ridden', discipline: found.discipline };
}
