/**
 * The pennant a member of a Prestige Club makes (Equoria-1zgbx.2).
 *
 * One free pennant per member per quarter, while the window is open (Q-DESK-778), for a player who
 * was in the club when the quarter ended and still is (Q-DESK-1078). A membership row that exists
 * now and began before that moment proves both: leaving deletes the row, and joining again starts
 * a new one. Nothing is paid, and nothing here reads coins, tokens or Premium.
 *
 * Locks: only the player's own ClubMembership row, FOR SHARE, so leaving (which locks it FOR
 * UPDATE) and making wait for each other. The Club row comes before memberships in the club lock
 * order (clubLock.mjs), so never lock it here. The unique key on maker and quarter lets one of two
 * presses write, also from two clubs; the other waits for it and answers with the same pennant.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameQuarterBounds, gameQuarterMonths } from '../../../utils/gameTime.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';

export const pennantMade = 'made';
export const pennantAlreadyMade = 'alreadyMade';
export const pennantNotMember = 'notMember';
export const pennantNotNamed = 'notNamed';
export const pennantWindowClosed = 'windowClosed';
export const pennantJoinedLater = 'joinedLater';

const pennantSelect = {
  id: true,
  quarter: true,
  prestigeQuarter: { select: { clubName: true } },
};

/** A pennant as players see it: months in words, never the quarter's code. */
const shownPennant = ({ id, quarter, prestigeQuarter }) => ({
  id,
  clubName: prestigeQuarter.clubName,
  months: gameQuarterMonths(quarter),
});

const isWindowOpen = (named, now) => now < named.closesAt;
const wasMemberAtEnd = (membership, quarter) =>
  membership.joinedAt < gameQuarterBounds(quarter).end;

/**
 * Make the player's pennant for one of a club's Prestige quarters.
 *
 * @param {{ clubId: number, userId: string, prestigeQuarterId: number, clock?: () => Date }} request
 *   `clock` is read once the membership is held, so time spent waiting counts.
 * @returns {Promise<{ outcome: string, pennant?: object, quarter?: string }>} `pennant` with 'made'
 *   and 'alreadyMade' (perhaps from another of the player's clubs), `quarter` with 'joinedLater'
 */
export function makeClubPrestigePiece({
  clubId,
  userId,
  prestigeQuarterId,
  clock = () => new Date(),
}) {
  return withRetryableTxMapping(
    prisma.$transaction(async tx => {
      const [membership] = await tx.$queryRaw`
        SELECT "joinedAt" FROM "ClubMembership"
        WHERE "clubId" = ${clubId} AND "userId" = ${userId} FOR SHARE`;
      if (!membership) {
        return { outcome: pennantNotMember };
      }
      // The clock before the deadline: under READ COMMITTED the next query sees everything saved
      // by the time it starts, so a deadline Time Back moved by `now` is the one that counts.
      const now = clock();
      const named = await tx.clubPrestigeQuarter.findFirst({
        where: { id: prestigeQuarterId, clubId },
        select: { quarter: true, closesAt: true },
      });
      if (!named) {
        return { outcome: pennantNotNamed };
      }
      const { quarter } = named;
      if (!isWindowOpen(named, now)) {
        return { outcome: pennantWindowClosed };
      }
      if (!wasMemberAtEnd(membership, quarter)) {
        return { outcome: pennantJoinedLater, quarter };
      }
      const { count } = await tx.clubPrestigePiece.createMany({
        data: [
          {
            clubPrestigeQuarterId: prestigeQuarterId,
            quarter,
            madeById: userId,
            ownerId: userId,
            madeAt: now,
          },
        ],
        skipDuplicates: true,
      });
      const piece = await tx.clubPrestigePiece.findFirstOrThrow({
        where: { madeById: userId, quarter },
        select: pennantSelect,
      });
      return {
        outcome: count === 1 ? pennantMade : pennantAlreadyMade,
        pennant: shownPennant(piece),
      };
    }),
    { message: 'Club service is busy right now, please retry in a moment.' },
  );
}

const namedSelect = { id: true, clubId: true, clubName: true, quarter: true, closesAt: true };

/** The latest quarter each of these clubs won; a club never named has none. */
const latestNamedQuarters = clubIds =>
  prisma.clubPrestigeQuarter.findMany({
    where: { clubId: { in: clubIds } },
    orderBy: [{ clubId: 'asc' }, { quarter: 'desc' }],
    distinct: ['clubId'],
    select: namedSelect,
  });

/** For club cards: the months each club was last a Prestige Club for. */
export async function latestPrestigeMonths(clubIds) {
  const latest = await latestNamedQuarters(clubIds);
  return latest.map(({ clubId, quarter }) => ({ clubId, months: gameQuarterMonths(quarter) }));
}

/**
 * The Prestige quarters of the player's own clubs: the latest of each club, and any other whose
 * window is still open. Newest first. `made` is their pennant of that quarter from any club.
 */
export async function prestigeOfPlayer(userId, now = new Date()) {
  const memberships = await prisma.clubMembership.findMany({
    where: { userId },
    select: { clubId: true, joinedAt: true },
  });
  const membershipOf = new Map(memberships.map(row => [row.clubId, row]));
  const clubIds = [...membershipOf.keys()];
  const open = await prisma.clubPrestigeQuarter.findMany({
    where: { clubId: { in: clubIds }, closesAt: { gt: now } },
    select: namedSelect,
  });
  const latest = await latestNamedQuarters(clubIds);
  const named = [...new Map([...open, ...latest].map(row => [row.id, row])).values()].sort(
    (a, b) => b.quarter.localeCompare(a.quarter) || a.clubName.localeCompare(b.clubName),
  );
  const pieces = await prisma.clubPrestigePiece.findMany({
    where: { madeById: userId, quarter: { in: named.map(({ quarter }) => quarter) } },
    select: pennantSelect,
  });
  const madeIn = new Map(pieces.map(piece => [piece.quarter, shownPennant(piece)]));

  return named.map(row => {
    const windowOpen = isWindowOpen(row, now);
    const wasMember = wasMemberAtEnd(membershipOf.get(row.clubId), row.quarter);
    const made = madeIn.get(row.quarter) ?? null;
    return {
      id: row.id,
      clubId: row.clubId,
      clubName: row.clubName,
      months: gameQuarterMonths(row.quarter),
      closesAt: row.closesAt,
      windowOpen,
      wasMember,
      canMake: windowOpen && wasMember && !made,
      made,
    };
  });
}
