/**
 * The sentences a player reads in their own activity list (Equoria-mko1d).
 *
 * An XP event's stored reason is the once-only record of an award (competitionAwards.mjs,
 * vanishedShare.mjs), so it is never changed. Only what is sent to the player is worded here:
 * a show number becomes the show's name, a placed horse is called by the name it has now, and the
 * record of a placing whose horse had gone is said in plain words. Any other reason is already a
 * sentence and is sent as it is.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';

const placingReason =
  /^((\d+)(?:st|nd|rd|th) place with horse )(.*) in (.+?)(?: \(show (\d+)\))?$/s;
const goneHorseReason =
  /^(Show|Parade) (\d+) placing ([123]): owner XP for a placed horse that was gone before payout$/;

// A Conformation Show or a Parade can store its show type where the discipline goes.
const showTypeNames = { conformation: 'Conformation', parade: 'Parade' };
const places = { 1: '1st', 2: '2nd', 3: '3rd' };

const showIdIn = reason =>
  Number(placingReason.exec(reason)?.[5] ?? goneHorseReason.exec(reason)?.[2] ?? 0);

function sentence(reason, showNames, horseNames) {
  const showId = showIdIn(reason);
  const name = showNames.get(showId);
  const gone = goneHorseReason.exec(reason);
  if (gone) {
    const where = name ?? (gone[1] === 'Parade' ? 'a Parade' : 'a show');
    return `${places[gone[3]]} place at ${where} with a horse that is no longer here`;
  }
  const placing = placingReason.exec(reason);
  if (!placing) {
    return reason;
  }
  const [, placedWith, place, savedHorseName, discipline] = placing;
  const horseName = horseNames.get(`${showId}:${place}`) ?? savedHorseName;
  const words = `${placedWith}${horseName} in ${showTypeNames[discipline] ?? discipline}`;
  return name ? `${words} at ${name}` : words;
}

/**
 * The present name of each horse the player placed in these shows, keyed by show and place. A
 * reason names no horse but by its saved name, so a place the player took twice in one show (two
 * classes of a Conformation Show) is left out and keeps the saved names.
 */
async function placedHorseNames(userId, showIds) {
  const results = await prisma.competitionResult.findMany({
    where: { entrantUserId: userId, showId: { in: showIds } },
    select: { showId: true, placement: true, horse: { select: { name: true } } },
  });
  const names = new Map();
  for (const { showId, placement, horse } of results) {
    const key = `${showId}:${placement}`;
    names.set(key, names.has(key) ? undefined : horse.name);
  }
  return names;
}

/**
 * @param {string} userId - the player whose XP events these are.
 * @param {string[]} reasons - stored XP reasons.
 * @returns {Promise<string[]>} the sentence for each, in the same order.
 */
export async function activitySentences(userId, reasons) {
  const showIds = [...new Set(reasons.map(showIdIn).filter(id => id > 0))];
  const [shows, horseNames] = showIds.length
    ? await Promise.all([
        prisma.show.findMany({
          where: { id: { in: showIds } },
          select: { id: true, name: true },
        }),
        placedHorseNames(userId, showIds),
      ])
    : [[], new Map()];
  const showNames = new Map(shows.map(show => [show.id, show.name]));
  return reasons.map(reason => sentence(reason, showNames, horseNames));
}
