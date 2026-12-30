/**
 * The sentences a player reads in their own activity list (Equoria-mko1d).
 *
 * An XP event's stored reason is the once-only record of an award (competitionAwards.mjs,
 * vanishedShare.mjs), so it is never changed. Only what is sent to the player is worded here:
 * a show number becomes the show's name, and the record of a placing whose horse had gone is
 * said in plain words. Any other reason is already a sentence and is sent as it is.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';

const placingReason = /^(\d+(?:st|nd|rd|th) place with horse .*) in (.+?)(?: \(show (\d+)\))?$/s;
const goneHorseReason =
  /^(Show|Parade) (\d+) placing ([123]): owner XP for a placed horse that was gone before payout$/;

// A Conformation Show or a Parade can store its show type where the discipline goes.
const showTypeNames = { conformation: 'Conformation', parade: 'Parade' };
const places = { 1: '1st', 2: '2nd', 3: '3rd' };

const showIdIn = reason =>
  Number(placingReason.exec(reason)?.[3] ?? goneHorseReason.exec(reason)?.[2] ?? 0);

function sentence(reason, showNames) {
  const name = showNames.get(showIdIn(reason));
  const gone = goneHorseReason.exec(reason);
  if (gone) {
    const where = name ?? (gone[1] === 'Parade' ? 'a Parade' : 'a show');
    return `${places[gone[3]]} place at ${where} with a horse that is no longer here`;
  }
  const placing = placingReason.exec(reason);
  if (!placing) {
    return reason;
  }
  const [, placedWith, discipline] = placing;
  const words = `${placedWith} in ${showTypeNames[discipline] ?? discipline}`;
  return name ? `${words} at ${name}` : words;
}

/**
 * @param {string[]} reasons - stored XP reasons.
 * @returns {Promise<string[]>} the sentence for each, in the same order.
 */
export async function activitySentences(reasons) {
  const showIds = [...new Set(reasons.map(showIdIn).filter(id => id > 0))];
  const shows = showIds.length
    ? await prisma.show.findMany({
        where: { id: { in: showIds } },
        select: { id: true, name: true },
      })
    : [];
  const showNames = new Map(shows.map(show => [show.id, show.name]));
  return reasons.map(reason => sentence(reason, showNames));
}
