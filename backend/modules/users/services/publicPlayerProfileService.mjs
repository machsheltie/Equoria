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
import { liveHorseAgeYears, liveHorseSex } from '../../../utils/horseAge.mjs';
import { toPublicCrest } from '../rules/crestPublicView.mjs';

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
      username: true,
      level: true,
      createdAt: true,
      settings: true,
      // Equoria-e31ko.2 (CR-08): selected by name; only toPublicCrest's allow-list leaves this file.
      stableCrest: true,
      _count: { select: { horses: true } },
      horses: {
        take: 50,
        orderBy: [{ id: 'desc' }],
        select: {
          id: true,
          name: true,
          age: true,
          dateOfBirth: true,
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
    username: user.username,
    stableName: readOptionalText(user.settings, 'stableName'),
    crest: toPublicCrest(user.stableCrest),
    bio: readOptionalText(user.settings, 'bio'),
    level: user.level,
    joinedAt: user.createdAt,
    horseCount: user._count.horses,
    horses: user.horses.map(horse => ({
      id: horse.id,
      name: horse.name,
      breed: horse.breed?.name ?? 'Unknown',
      age: liveHorseAgeYears(horse),
      sex: liveHorseSex(horse),
      color: typeof horse.phenotype?.colorName === 'string' ? horse.phenotype.colorName : null,
      imageUrl: horse.imageUrl ?? null,
    })),
  };
}
