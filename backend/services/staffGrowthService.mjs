/**
 * Staff growth persistence (Equoria-xlw03): the hidden growth profile of riders and
 * grooms, the show count that levels them up, and the player-facing view of what has
 * been revealed. The rules themselves (counts, thresholds, reveals, the effects switch)
 * live in backend/constants/staffGrowth.mjs.
 *
 * The profile is in its own table (rider_growth_profiles / groom_growth_profiles) so no
 * read of a rider or groom row can carry unrevealed items; only `revealedGrowthView`
 * turns a profile into something a player sees, and it drops every hidden item and
 * every stored code name.
 *
 * Every function takes the caller's Prisma client or transaction; the writes are meant
 * to run inside the caller's transaction (player-state mutations are transactional).
 */

import { disciplineValues, horseTemperamentValues } from '../constants/schema.mjs';
import { groomItemsWithSkills } from '../constants/groomSkills.mjs';
import { staffLevelLabel, staffLevelStars } from '../constants/staffLevels.mjs';
import {
  applyGrowthShows,
  drawGrowthItems,
  growthItemCounts,
  growthItemTotal,
  growthRevealedCountForLevel,
  revealAllGrowthItems,
  revealRandomGrowthItems,
} from '../constants/staffGrowth.mjs';
import { activeTraitKeys, getTraitDefinition, traitRosterIds } from '../modules/traits/index.mjs';
import { staffPersonalityLabel } from '../utils/staffPublicView.mjs';
import { recordStaffGrowthNewsTx } from '../modules/staff/index.mjs';

const staffTables = Object.freeze({
  rider: Object.freeze({
    profile: 'riderGrowthProfile',
    staff: 'rider',
    key: 'riderId',
  }),
  groom: Object.freeze({
    profile: 'groomGrowthProfile',
    staff: 'groom',
    key: 'groomId',
  }),
});

function tablesFor(staffType) {
  const tables = staffTables[staffType];
  if (!tables) {
    throw new Error(`Staff type has no growth: ${String(staffType)}`);
  }
  return tables;
}

/** Authored headings for each kind (players never see stored names). */
const kindLabels = Object.freeze({
  trait: 'Horse traits',
  discipline: 'Disciplines',
  skill: 'Skills',
  temperament: 'Temperaments',
  breed: 'Favorite breeds',
});

/**
 * A stored profile's items as they are read everywhere here: a groom profile from before
 * Equoria-ywieu.2 has its disciplines turned into skills (`ensureGrowthProfileTx` saves that).
 */
const readItems = (staffType, items) =>
  staffType === 'groom' ? groomItemsWithSkills(items) : items;

/** The authored name of one growth item, or null when it has none (never a stored code). */
function growthItemLabel(item, breedNames) {
  if (item.kind === 'trait') {
    return getTraitDefinition(item.value)?.label ?? null;
  }
  if (item.kind === 'breed') {
    return breedNames.get(item.value) ?? null;
  }
  return typeof item.value === 'string' ? item.value : null;
}

/** The authored word for what an item is to the staff member. */
function growthItemNote(item) {
  return item.kind === 'breed' ? 'Favorite' : item.sign === 'negative' ? 'Weakness' : 'Strength';
}

/**
 * Draw a full set of hidden items for a staff member at `starLevel`, with as many
 * revealed as that level shows (none for a Rookie).
 */
async function drawProfileItems(client, staffType, starLevel, random) {
  const breeds = await client.breed.findMany({ select: { id: true }, orderBy: { id: 'asc' } });
  const items = drawGrowthItems(
    {
      traits: traitRosterIds,
      disciplines: disciplineValues,
      temperaments: horseTemperamentValues,
      breedIds: breeds.map(b => b.id),
    },
    random,
    staffType,
  );
  const revealCount = growthRevealedCountForLevel(starLevel);
  return revealCount >= growthItemTotal
    ? revealAllGrowthItems(items)
    : revealRandomGrowthItems(items, revealCount, random);
}

/**
 * Make sure a rider or groom has its growth profile, drawing one if not, and return it
 * locked FOR UPDATE for the rest of the caller's transaction. A staff member made
 * before growth existed gets a profile whose reveals match its current level. A groom
 * profile that still holds disciplines is saved with skills, once, under that lock.
 *
 * @param {Object} tx - Prisma transaction client
 * @param {'rider'|'groom'} staffType
 * @param {number} staffId
 * @param {{ random?: () => number }} [options]
 * @returns {Promise<{ items: Array, showsAtLevel: number }>}
 */
export async function ensureGrowthProfileTx(tx, staffType, staffId, { random = Math.random } = {}) {
  const t = tablesFor(staffType);
  const staff = await tx[t.staff].findUnique({
    where: { id: staffId },
    select: { starLevel: true },
  });
  if (!staff) {
    throw new Error(`${staffType} ${staffId} not found`);
  }
  const existing = await tx[t.profile].findUnique({ where: { [t.key]: staffId } });
  if (!existing) {
    const items = await drawProfileItems(tx, staffType, staff.starLevel, random);
    // skipDuplicates: a concurrent first read may have drawn it already; theirs stands.
    await tx[t.profile].createMany({
      data: [{ [t.key]: staffId, items }],
      skipDuplicates: true,
    });
  }
  const locked =
    staffType === 'rider'
      ? await tx.$queryRaw`SELECT "items", "showsAtLevel" FROM "rider_growth_profiles" WHERE "riderId" = ${staffId} FOR UPDATE`
      : await tx.$queryRaw`SELECT "items", "showsAtLevel" FROM "groom_growth_profiles" WHERE "groomId" = ${staffId} FOR UPDATE`;
  if (locked.length !== 1) {
    throw new Error(`${staffType} ${staffId} growth profile could not be read`);
  }
  const items = readItems(staffType, locked[0].items);
  if (items !== locked[0].items) {
    await tx[t.profile].update({ where: { [t.key]: staffId }, data: { items } });
  }
  return {
    items,
    showsAtLevel: locked[0].showsAtLevel,
    starLevel: staff.starLevel,
  };
}

/**
 * Record shows a rider or groom has completed and apply the level-ups they earn: the
 * star level rises, the count restarts at the new level, and each step reveals 3 random
 * hidden items (all at Expert). The price follows the new level from the next payday
 * (q235): nothing is charged here. A groom's profile also counts every horse it has presented
 * (Equoria-ywieu.1, Q-DESK-543); that count never starts again and goes on at Expert.
 *
 * Call inside the settling transaction, after the staff row is written or locked.
 *
 * @param {Object} tx
 * @param {'rider'|'groom'} staffType
 * @param {number} staffId
 * @param {number} [shows]
 * @param {{ random?: () => number, competitorJob?: boolean }} [options] - competitorJob: the
 *   owner holds the Competitor job (Equoria-prcv0); the caller reads it
 * @returns {Promise<{ starLevel: string, showsAtLevel: number, levelsGained: string[], news: Array }>} `news`: the
 *   notification rows written; hand them to finalizeStaffNews after the commit
 */
export async function recordStaffShowsTx(tx, staffType, staffId, shows = 1, options = {}) {
  const { random = Math.random, competitorJob = false } = options;
  const t = tablesFor(staffType);
  const profile = await ensureGrowthProfileTx(tx, staffType, staffId, { random });
  const next = applyGrowthShows(profile, shows, random, { competitorJob });
  await tx[t.profile].update({
    where: { [t.key]: staffId },
    data: {
      items: next.items,
      showsAtLevel: next.showsAtLevel,
      ...(staffType === 'groom' ? { horsesPresented: { increment: shows } } : {}),
    },
  });
  if (next.starLevel !== profile.starLevel) {
    await tx[t.staff].update({ where: { id: staffId }, data: { starLevel: next.starLevel } });
  }
  // Equoria-dkqdz: the owner is told of a new star and of each item that just came to light,
  // in this same transaction. The caller sends the nudge after its commit (finalizeStaffNews).
  const news = await recordGrowthNewsTx(tx, staffType, staffId, profile, next);
  return {
    starLevel: next.starLevel,
    showsAtLevel: next.showsAtLevel,
    levelsGained: next.levelsGained,
    news,
  };
}

/** The news rows for one growth step: a star gained, and every item newly revealed (never a hidden one). */
async function recordGrowthNewsTx(tx, staffType, staffId, before, after) {
  const staff = await tx[tablesFor(staffType).staff].findUnique({ where: { id: staffId } });
  const newlyRevealed = after.items.filter(
    (item, i) => item.revealed && !before.items[i]?.revealed,
  );
  if (!staff?.userId || (after.levelsGained.length === 0 && newlyRevealed.length === 0)) {
    return [];
  }
  const breedIds = newlyRevealed.filter(i => i.kind === 'breed').map(i => i.value);
  const breeds = breedIds.length
    ? await tx.breed.findMany({ where: { id: { in: breedIds } }, select: { id: true, name: true } })
    : [];
  const breedNames = new Map(breeds.map(b => [b.id, b.name]));
  const revealed = newlyRevealed
    .map(item => ({ label: growthItemLabel(item, breedNames), note: growthItemNote(item) }))
    .filter(item => item.label !== null);
  return recordStaffGrowthNewsTx(tx, {
    staffType,
    staffId,
    userId: staff.userId,
    staffName: staffType === 'rider' ? `${staff.firstName} ${staff.lastName}` : staff.name,
    starLevel: after.starLevel,
    levelsGained: after.levelsGained,
    revealed,
  });
}

/**
 * What a player may see of staff members' growth: level, personality and ONLY the
 * revealed items, as authored labels. Hidden items appear only as a count per kind.
 * Read-only: a staff member without a profile yet shows nothing revealed, so callers
 * that serve a player run `ensureGrowthProfileTx` first (the discovery reads do, and
 * every hire and pool return makes the profile).
 *
 * @param {Object} client - Prisma client or transaction
 * @param {'rider'|'groom'} staffType
 * @param {Array<{ id: number, starLevel: string, personality: string }>} staffRows
 * @returns {Promise<Map<number, Object>>} staff id -> view
 */
export async function revealedGrowthViews(client, staffType, staffRows) {
  const t = tablesFor(staffType);
  const ids = staffRows.map(s => s.id);
  const profiles =
    ids.length > 0 ? await client[t.profile].findMany({ where: { [t.key]: { in: ids } } }) : [];
  const itemsById = new Map(
    profiles.map(p => [p[t.key], Array.isArray(p.items) ? readItems(staffType, p.items) : []]),
  );
  const breedIds = new Set();
  for (const items of itemsById.values()) {
    for (const item of items) {
      if (item.kind === 'breed' && item.revealed) {
        breedIds.add(item.value);
      }
    }
  }
  const breeds =
    breedIds.size > 0
      ? await client.breed.findMany({
          where: { id: { in: [...breedIds] } },
          select: { id: true, name: true },
        })
      : [];
  const breedNames = new Map(breeds.map(b => [b.id, b.name]));

  const views = new Map();
  for (const staff of staffRows) {
    const items = itemsById.get(staff.id) ?? [];
    const categories = Object.entries(growthItemCounts[staffType]).map(([kind, total]) => {
      const revealed = items
        .filter(item => item.kind === kind && item.revealed)
        .map(item => ({
          label: growthItemLabel(item, breedNames),
          sign: item.sign,
          note: growthItemNote(item),
        }))
        .filter(item => item.label !== null);
      // Only authored words reach the player: no stored kind or value codes.
      return { label: kindLabels[kind], total, revealed };
    });
    const revealedCount = categories.reduce((n, c) => n + c.revealed.length, 0);
    views.set(staff.id, {
      starLevel: staff.starLevel,
      stars: staffLevelStars(staff.starLevel),
      levelLabel: staffLevelLabel(staff.starLevel),
      // The stored word stays as a key for the badge; players read the label.
      personality: staff.personality,
      personalityLabel: staffPersonalityLabel(staff.personality),
      totalItems: growthItemTotal,
      revealedCount,
      categories,
    });
  }
  return views;
}

/** One staff member's view (see revealedGrowthViews). */
export async function revealedGrowthView(client, staffType, staffRow) {
  const views = await revealedGrowthViews(client, staffType, [staffRow]);
  return views.get(staffRow.id);
}

/**
 * The staff member's REVEALED growth items that bear on one horse (owner rulings
 * Q-DESK-505 2026-12-07 and Q-DESK-517 B 2026-12-08: nothing about fit shows until the
 * stars reveal it): a temperament item for the horse's temperament, a favorite breed
 * that is the horse's breed, and a horse-trait item for a trait ACTIVE on the horse
 * (activeTraitKeys, the same set the show scorer reads: revealed, not hidden, not
 * dormant; Equoria-suky9). Hidden items never appear, and a trait hidden or dormant on
 * the horse is never matched, even on a malformed row that also lists it, so the
 * answer names neither an unrevealed like or dislike nor a trait that does nothing.
 * Disciplines and skills are not about one horse and are left out. Authored words only, in
 * the same words as the staff member's profile; no numbers, no stored codes. Read-only:
 * a staff member without a profile yet has nothing revealed.
 *
 * @param {Object} client - Prisma client or transaction
 * @param {'rider'|'groom'} staffType
 * @param {number} staffId
 * @param {{ temperament: string|null, breedId: number|null, epigeneticModifiers: unknown }} horse
 * @returns {Promise<Array<{ heading: string, label: string, note: string }>>}
 */
export async function revealedGrowthMatchesForHorse(client, staffType, staffId, horse) {
  const t = tablesFor(staffType);
  const profile = await client[t.profile].findUnique({ where: { [t.key]: staffId } });
  const items = Array.isArray(profile?.items) ? profile.items : [];
  const shownTraits = new Set(activeTraitKeys(horse.epigeneticModifiers));
  const bearsOnHorse = item =>
    (item.kind === 'temperament' && item.value === horse.temperament) ||
    (item.kind === 'breed' && Number.isInteger(horse.breedId) && item.value === horse.breedId) ||
    (item.kind === 'trait' && shownTraits.has(item.value));
  const matches = items.filter(item => item.revealed === true && bearsOnHorse(item));

  const breed = matches.some(item => item.kind === 'breed')
    ? await client.breed.findUnique({
        where: { id: horse.breedId },
        select: { id: true, name: true },
      })
    : null;
  const breedNames = new Map(breed ? [[breed.id, breed.name]] : []);

  return Object.keys(growthItemCounts[staffType]).flatMap(kind =>
    matches
      .filter(item => item.kind === kind)
      .map(item => ({
        heading: kindLabels[kind],
        label: growthItemLabel(item, breedNames),
        note: growthItemNote(item),
      }))
      .filter(item => item.label !== null),
  );
}
