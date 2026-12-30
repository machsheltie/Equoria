/**
 * E2E fixture: a player among friends who each have XP and a horse with prize money
 * (Equoria-yaagy.5), so the Friends boards hold a known order of places, past a hundred.
 *
 * The rows are written from the spec's own Node process, straight into the test database (the
 * friends.ts pattern). The page reads them over the real API.
 *
 * NOT PERMITTED here: production routes, `x-test-*` headers, or anything that runs inside the
 * backend process.
 */
import { gameCalendarDate } from '../../../backend/utils/gameTime.mjs';
import { loadE2ePrisma } from '../helpers/e2eTestStack.mjs';
import { fillFriendLists } from './friends';

type PrismaSubset = {
  user: {
    findMany: (_a: {
      where: { username: { in: string[] } };
      select: { id: true; username: true };
    }) => Promise<Array<{ id: string; username: string }>>;
    update: (_a: { where: { id: string }; data: { xp: number } }) => Promise<unknown>;
  };
  horse: {
    createMany: (_a: { data: Array<Record<string, unknown>> }) => Promise<unknown>;
    update: (_a: { where: { id: number }; data: Record<string, unknown> }) => Promise<unknown>;
    deleteMany: (_a: { where: { userId: { in: string[] } } }) => Promise<unknown>;
  };
};

/** The prize money of the friends' horses: 90,000 for the first, 100 less for each next one. */
const earningsOf = (index: number) => 90_000 - index * 100;

/** A cut-out as wide as any, so that a horse stands behind the You ribbon on her plinth. */
const imageUrl = '/images/breeds/morgan/goldenpalomino.webp';

/**
 * Every friend gets 5,000 XP and the horse of the same index. The player has 4,999 XP, the last
 * place, and their own horse the third most prize money. Returns a function that removes the friends.
 */
export async function fillFriendsBoards(
  player: { userId: string; starterHorseId: number },
  friends: { username: string; horseName: string }[]
): Promise<() => Promise<void>> {
  const prisma = (await loadE2ePrisma()) as PrismaSubset;
  const usernames = friends.map(({ username }) => username);
  const removeFriends = await fillFriendLists(player.userId, { friends: usernames, xp: 5000 });
  const users = await prisma.user.findMany({
    where: { username: { in: usernames } },
    select: { id: true, username: true },
  });
  const idOf = new Map(users.map(({ id, username }) => [username, id]));

  await prisma.horse.createMany({
    data: friends.map(({ username, horseName }, index) => ({
      userId: idOf.get(username),
      name: horseName,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -60),
      temperament: 'Spirited',
      gaitScores: {},
      imageUrl,
      totalEarnings: earningsOf(index),
    })),
  });
  await prisma.user.update({ where: { id: player.userId }, data: { xp: 4999 } });
  await prisma.horse.update({
    where: { id: player.starterHorseId },
    data: { totalEarnings: earningsOf(1) - 50, imageUrl },
  });
  return async () => {
    await prisma.horse.deleteMany({ where: { userId: { in: users.map(({ id }) => id) } } });
    await removeFriends();
  };
}

/**
 * The player's starter and four more mares, each with prize money: five places on the horse
 * earnings board, so the list of own horses has a full turn and a last turn of two.
 * Returns a function that deletes all the player's horses, the starter too.
 */
export async function fillOwnHorses(player: {
  userId: string;
  starterHorseId: number;
}): Promise<() => Promise<void>> {
  const prisma = (await loadE2ePrisma()) as PrismaSubset;
  await prisma.horse.createMany({
    data: [1, 2, 3, 4].map((index) => ({
      userId: player.userId,
      name: `Own Mare ${index}`,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -60),
      temperament: 'Spirited',
      gaitScores: {},
      imageUrl,
      totalEarnings: earningsOf(index),
    })),
  });
  await prisma.horse.update({
    where: { id: player.starterHorseId },
    data: { totalEarnings: earningsOf(0), imageUrl },
  });
  return async () => {
    await prisma.horse.deleteMany({ where: { userId: { in: [player.userId] } } });
  };
}
