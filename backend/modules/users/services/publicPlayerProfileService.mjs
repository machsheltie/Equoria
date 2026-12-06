/**
 * Public Player Profile read service (Equoria-h3b6u, BF-02).
 *
 * Returns a strictly scoped, PII-free public profile for any player looked up
 * from Community -> Player Search (`/players` -> `/players/:username`).
 *
 * Security (CWE-200 / CWE-359): NEVER selects or returns email, firstName,
 * lastName, password, dateOfBirth, money, settings internals, or unrevealed
 * horse traits.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';

function readOptionalText(settings, key) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return null;
  }
  const value = settings[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

/**
 * Look up a player's safe public profile by username (case-insensitive exact match).
 *
 * @param {string} username
 * @returns {Promise<object|null>}
 */
export async function getPublicPlayerProfileByUsername(username) {
  const clean = typeof username === 'string' ? username.trim() : '';
  if (!clean) {
    return null;
  }

  const user = await prisma.user.findFirst({
    where: { username: { equals: clean, mode: 'insensitive' } },
    select: {
      id: true,
      username: true,
      level: true,
      createdAt: true,
      settings: true,
      _count: { select: { horses: true } },
      horses: {
        take: 50,
        orderBy: [{ id: 'desc' }],
        select: {
          id: true,
          name: true,
          age: true,
          sex: true,
          phenotype: true,
          imageUrl: true,
          breed: { select: { name: true } },
        },
      },
    },
  });

  if (!user) {
    return null;
  }

  return {
    id: user.id,
    username: user.username,
    stableName: readOptionalText(user.settings, 'stableName'),
    bio: readOptionalText(user.settings, 'bio'),
    level: user.level,
    joinedAt: user.createdAt,
    horseCount: user._count.horses,
    horses: user.horses.map(horse => ({
      id: horse.id,
      name: horse.name,
      breed: horse.breed?.name ?? 'Unknown',
      age: horse.age,
      sex: horse.sex,
      color: horse.phenotype?.colorName ?? null,
      imageUrl: horse.imageUrl ?? null,
    })),
  };
}
