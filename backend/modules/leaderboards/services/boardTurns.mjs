/**
 * A turn of a leaderboard (Equoria-yaagy.1): the places from `from` on, and the champions
 * (places 1 to 3) that stay on the stand whichever turn is shown.
 *
 * Turns are cut from blocks of 100 places, which the caller caches, so turning through a
 * block reads and counts the board once.
 */

export const blockSize = 100;
export const maxTurn = 50;

const championCount = 3;

const subjectOf = entry => entry.horseId ?? entry.clubId ?? entry.ownerId;

const blockStartOf = place => Math.floor((place - 1) / blockSize) * blockSize;

/**
 * Two blocks can be from different moments, so a horse that moved between them can stand in
 * both. It is shown at the place met first, champions before rows; the other place is left
 * out, never filled.
 *
 * @param {(skip: number) => Promise<{ entries: object[], total: number }>} readBlock - the
 *   100 places after `skip`.
 * @param {{ from: number, take: number }} turn - the first place, and how many at most.
 * @returns {Promise<{ champions: object[], entries: object[], total: number }>}
 */
export async function readTurn(readBlock, { from, take }) {
  const first = await readBlock(0);
  const champions = first.entries.slice(0, championCount);
  const end = from + take;

  let { total } = first;
  const inTurn = [];
  // A block past the end of the board is not read, however far `from` points.
  for (
    let skip = blockStartOf(from);
    skip < end - 1 && (skip === 0 || skip < first.total);
    skip += blockSize
  ) {
    const block = skip === 0 ? first : await readBlock(skip);
    inTurn.push(...block.entries.filter(({ rank }) => rank >= from && rank < end));
    ({ total } = block);
  }

  const places = new Map(champions.map(entry => [subjectOf(entry), entry.rank]));
  const entries = inTurn.filter(entry => {
    const subject = subjectOf(entry);
    if (!places.has(subject)) {
      places.set(subject, entry.rank);
    }
    return places.get(subject) === entry.rank;
  });
  // A later block may have counted fewer than an earlier one shows.
  return { champions, entries, total: Math.max(total, entries.at(-1)?.rank ?? 0) };
}
