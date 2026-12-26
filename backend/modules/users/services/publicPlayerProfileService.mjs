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
import { unsettledXpOfPlayer } from '../rules/playerResults.mjs';
import { levelForXp } from './userModelService.mjs';
import { readBio } from '../rules/bioText.mjs';

function readOptionalText(settings, key) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return null;
  }
  const value = settings[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

/**
 * The level other players see. Like the Player XP board it counts a show once every placement
 * is paid (Equoria-g31m4); the player's own pages and what the level unlocks use the stored
 * one. A stored level above the one the XP gives was not raised by a show, so it stays.
 */
function settledLevel({ level, xp }, unsettledXp) {
  return level > levelForXp(xp) ? level : Math.min(level, levelForXp(xp - unsettledXp));
}

/**
 * Look up a player's safe public profile by exact username, with a fallback for unique case variants.
 *
 * @param {string} username
 * @param {{ client?: object }} [options] a Prisma client
 * @returns {Promise<object|null>}
 */
export async function getPublicPlayerProfileByUsername(username, { client = prisma } = {}) {
  const clean = typeof username === 'string' ? username.trim() : '';
  if (!clean) {
    return null;
  }

  // One snapshot, so a placement paid between the reads is in both or in neither.
  const { user, unsettledXp } = await client.$transaction(
    async tx => {
      const exactMatch = await tx.user.findUnique({
        where: { username: clean },
        select: { id: true },
      });
      let id = exactMatch?.id;
      if (!id) {
        // Equality treats underscores and percent signs as literal characters.
        const matches = await tx.$queryRaw`
          SELECT id FROM "User" WHERE lower(username) = lower(${clean}) LIMIT 2
        `;
        if (matches.length !== 1) {
          return { user: null, unsettledXp: 0 };
        }
        id = matches[0].id;
      }

      const user = await tx.user.findFirst({
        where: { id },
        select: {
          id: true, // for the read below; never returned
          username: true,
          level: true,
          xp: true, // for settledLevel; never returned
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
      return { user, unsettledXp: user ? await unsettledXpOfPlayer(tx, user.id) : 0 };
    },
    // Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
    { isolationLevel: 'RepeatableRead', maxWait: 10_000 },
  );

  if (!user) {
    return null;
  }

  return {
    username: user.username,
    stableName: readOptionalText(user.settings, 'stableName'),
    crest: toPublicCrest(user.stableCrest),
    bio: readBio(user.settings) || null,
    level: settledLevel(user, unsettledXp),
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
