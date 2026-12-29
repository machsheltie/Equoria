/**
 * A visit to any player's horse: the one horse page in visitor mode
 * (application query layer; Equoria-q4uem.9).
 *
 * Owner rulings (Stacey):
 *   2026-10-26 q90 — another player's horse opens the same horse page in a
 *     read-only visitor mode: public facts only, plus a "Standing at stud"
 *     plaque with the fee, Public or Private, and the owner.
 *   2026-10-27 q107 — a requesting mare is seen the same way: stats, revealed
 *     traits, lineage and health. Hidden traits stay hidden.
 *   2026-10-16 S-Q9 / 2026-10-19 — a revealed trait is public forever; an
 *     unrevealed hidden trait is seen by no player, the owner included.
 *   2026-10-28 q205 / q215 / q174 / q213 — visitors see everything on a
 *     horse's page, read-only: the show record (Win/Place/Show, Winnings,
 *     Points), the Horse Details (breed, age, birth, colour with shade,
 *     markings, temperament), the Care Team, and Trait Discovery: every
 *     revealed and dormant trait by name and a COUNT of hidden ones (players
 *     may know how many traits a horse carries, never a hidden name).
 *
 * It composes Horses data with the Breeding projection (withoutUnrevealedTraits)
 * and the Marketplace sale fields, so it lives above the domain modules.
 *
 * Coordinator directive 2026-10-28 (q205): the visitor page is the owner's
 * horse page, read-only, so this read also carries what each of that page's
 * visitor tabs shows (Overview, Disciplines, Genetics, Conformation, Gaits,
 * Show Results, Pedigree, Stud/Sale): all twelve stats, discipline scores,
 * conformation, gaits, health bands and bond, conformation title, offspring.
 * The show results ledger pages through GET /horses/:id/visit/show-results.
 *
 * The view is an allow-list: nothing from the horse row reaches the response
 * unless it is named below. No owner id, no balance, no genotype, no hidden
 * trait name.
 */
import prisma from '../../../packages/database/prismaClient.mjs';
import { studStatuses } from '../../constants/schema.mjs';
import { withHealth } from '../../utils/horseHealth.mjs';
import { getHorseAgeYears, liveHorseSex } from '../../utils/horseAge.mjs';
import { asFlagObject } from '../../utils/jsonbArrayGuard.mjs';
import { withoutUnrevealedTraits } from '../../modules/breeding/index.mjs';
import { getHorseShowResults } from '../../modules/competition/index.mjs';
import { groomingLines } from '../../modules/economy/index.mjs';
import {
  resultsOfSettledShows,
  unsettledGainsOfHorse,
  withoutUnsettledStatGains,
} from '../../modules/users/index.mjs';
import {
  dormantTraitKeys,
  playerTraitDefinition,
  publicTraitModifiers,
} from '../../modules/traits/index.mjs';
import {
  breedingAgeState,
  calculateOverallConformation,
  camarilloRegistrationStatus,
  starterStatKeys,
  storedMarkingsOf,
  visibleWhitePattern,
  getHorseFoalsPage,
} from '../../modules/horses/index.mjs';

const studModeByStatus = Object.freeze({
  [studStatuses.public]: 'public',
  [studStatuses.private]: 'private',
});

/** The ten stats (CHAT-1208-TEN-STAT, Equoria-10u77.2; the retired boldness and endurance are not shown). */
const statNames = Object.freeze([...starterStatKeys]);

/** All ten stats, as the owner's page shows them (q205: visitors see everything). */
function publicStats(horse) {
  return Object.fromEntries(statNames.map(name => [name, horse[name] ?? 0]));
}

/** A JSON column's numeric entries, or null when the column holds no object. */
function numbersOf(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      ([, entry]) => typeof entry === 'number' && Number.isFinite(entry),
    ),
  );
}

/** Conformation as the owner's Conformation tab reads it; null for a horse without scores. */
function conformationOf(row) {
  const scores = numbersOf(row.conformationScores);
  if (!scores || Object.keys(scores).length === 0) {
    return null;
  }
  return {
    ...scores,
    overallConformation:
      scores.overallConformation ?? calculateOverallConformation(row.conformationScores),
  };
}

/** Gait scores as the owner's Gaits tab reads them; null for a horse without them. */
function gaitsOf(row) {
  const gaits = row.gaitScores;
  return gaits !== null && typeof gaits === 'object' && !Array.isArray(gaits) ? gaits : null;
}

function parentOf(row) {
  return row ? { id: row.id, name: row.name } : null;
}

/** "4", "1st" or 4 -> 4; anything else -> 0 (the horse page's rule). */
function placementNumber(placement) {
  if (typeof placement === 'number') {
    return placement;
  }
  const match = String(placement ?? '').match(/^(\d+)/);
  return match ? Number.parseInt(match[1], 10) : 0;
}

/**
 * Win/Place/Show (1st, 2nd, 3rd finishes, q224), Winnings (prize money of
 * every result) and Points (cumulative Horse Points): the line under the
 * horse's name (q225), the same counts the owner's competition history reads,
 * less any show still paying its placements (Equoria-54vp8), as the show list below it.
 * `tx` is the snapshot the horse row was read in.
 */
async function showRecordOf(row, tx) {
  const groups = await tx.competitionResult.groupBy({
    by: ['placement'],
    where: { horseId: row.id, ...resultsOfSettledShows },
    _count: { _all: true },
    _sum: { prizeWon: true },
  });
  const unsettled = await unsettledGainsOfHorse(tx, row.id);
  const record = {
    wins: 0,
    secondPlaces: 0,
    thirdPlaces: 0,
    winnings: 0,
    points: Math.max(0, (row.horseXp ?? 0) - unsettled.horsePoints),
  };
  for (const group of groups) {
    const place = placementNumber(group.placement);
    if (place === 1) {
      record.wins += group._count._all;
    } else if (place === 2) {
      record.secondPlaces += group._count._all;
    } else if (place === 3) {
      record.thirdPlaces += group._count._all;
    }
    record.winnings += Number(group._sum.prizeWon ?? 0);
  }
  return record;
}

const staffSelect = { firstName: true, lastName: true, starLevel: true };
const staffName = staff => `${staff.firstName} ${staff.lastName}`.trim();

/**
 * The horse's Care Team as a visitor sees it (q205): each assigned staff
 * member's name and star level, or null. Only staff on the horse owner's own
 * books count, as on the owner's page. `tx` is the snapshot the horse row was read in.
 */
async function careTeamOf(row, tx) {
  const ownerId = row.userId;
  if (!ownerId) {
    return { trainer: null, groom: null, rider: null };
  }
  const trainer = await tx.trainerAssignment.findFirst({
    where: { horseId: row.id, isActive: true, trainer: { userId: ownerId } },
    orderBy: { id: 'asc' },
    select: { trainer: { select: staffSelect } },
  });
  const groom = await tx.groomAssignment.findFirst({
    where: { foalId: row.id, isActive: true, groom: { userId: ownerId } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { groom: { select: { name: true, starLevel: true } } },
  });
  const rider = await tx.riderAssignment.findFirst({
    where: { horseId: row.id, isActive: true, rider: { userId: ownerId } },
    orderBy: { id: 'asc' },
    select: { rider: { select: staffSelect } },
  });
  return {
    trainer: trainer
      ? { name: staffName(trainer.trainer), starLevel: trainer.trainer.starLevel }
      : null,
    groom: groom ? { name: groom.groom.name, starLevel: groom.groom.starLevel } : null,
    rider: rider ? { name: staffName(rider.rider), starLevel: rider.rider.starLevel } : null,
  };
}

/** One named trait as a player may see it: authored label, never the rarity. */
function namedTrait(key) {
  const definition = playerTraitDefinition(key);
  return {
    key,
    label: definition?.label ?? null,
    type: definition?.type ?? null,
    description: definition?.description ?? null,
  };
}

/**
 * Trait Discovery (q174 / q213): revealed and dormant traits by name, hidden
 * traits as a count only. The game owner (`includeHidden`, Equoria-w4bvy) also
 * gets the hidden traits by name, in their own `hidden` list.
 */
function traitDiscoveryOf(row, includeHidden) {
  const view = publicTraitModifiers(row.epigeneticModifiers, { includeHidden });
  const discovery = {
    positive: view.positive.map(namedTrait),
    negative: view.negative.map(namedTrait),
    dormant: dormantTraitKeys(row.epigeneticModifiers).map(namedTrait),
    hiddenCount: view.hiddenCount,
  };
  if (includeHidden) {
    discovery.hidden = view.hidden.map(namedTrait);
  }
  return discovery;
}

/** The marking words the horse page draws; a visitor is sent these names and no others. */
const advancedMarkingNames = [
  'bloodyShoulderPresent',
  'snowflakePresent',
  'frostPresent',
  'bodyWhitePresent',
  'sparseManeTailPresent',
];
const modifierNames = ['isSooty', 'isFlaxen', 'hasPangare', 'isRabicano'];

/** The names a stored group has set to true, or null when it has none (Equoria-bj9pb). */
function wordsSet(stored, names) {
  const set = names.filter(name => stored?.[name] === true);
  return set.length > 0 ? Object.fromEntries(set.map(name => [name, true])) : null;
}

/** The visible phenotype: colour, shade and markings (never the genotype). */
function coatOf(phenotype) {
  const { shade } = phenotype;
  const { faceMarking, legMarkings, advancedMarkings, modifiers } = storedMarkingsOf(phenotype);
  return {
    shade: typeof shade === 'string' && shade.length > 0 ? shade : null,
    faceMarking,
    legMarkings,
    advancedMarkings: wordsSet(advancedMarkings, advancedMarkingNames),
    modifiers: wordsSet(modifiers, modifierNames),
  };
}

/**
 * The visitor view of a horse, or null when there is no such horse.
 *
 * @param {number} horseId
 * @param {string} viewerId
 * @param {{ includeHiddenTraits?: boolean, client?: object }} [options] - includeHiddenTraits:
 *   true only for the game owner (`traits.hidden.view`): Trait Discovery then names hidden
 *   traits too; client: a Prisma client.
 */
export async function getHorseVisit(
  horseId,
  viewerId,
  { includeHiddenTraits = false, client = prisma } = {},
) {
  // Every read shares one snapshot, so a placement paid between them is in all of them or in
  // none, and what a show still paying has added to the horse is left out (Equoria-54vp8).
  const visit = await client.$transaction(
    async tx => {
      const stored = await tx.horse.findUnique({
        where: { id: horseId },
        include: {
          breed: { select: { name: true } },
          user: { select: { username: true } },
          sire: { select: { id: true, name: true } },
          dam: { select: { id: true, name: true } },
        },
      });
      if (!stored) {
        return null;
      }
      const [row] = await withoutUnsettledStatGains(tx, [stored]);
      return {
        row,
        showRecord: await showRecordOf(row, tx),
        careTeam: await careTeamOf(row, tx),
        offspring: await getHorseFoalsPage(row.id, { client: tx }),
      };
    },
    // Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
    { isolationLevel: 'RepeatableRead', maxWait: 10_000 },
  );
  if (!visit) {
    return null;
  }
  const { row, showRecord, careTeam, offspring } = visit;
  const view = withoutUnrevealedTraits(row);
  const traits = asFlagObject(view.epigeneticModifiers);
  const phenotype = asFlagObject(row.phenotype);
  // A horse stands at stud only at the breeding ages, whatever its stored status (Equoria-wa1ze).
  const studMode = breedingAgeState(row) ? null : (studModeByStatus[row.studStatus] ?? null);
  const health = withHealth(row);

  return {
    id: row.id,
    name: row.name,
    breed: row.breed?.name ?? null,
    breedRegistrationStatus: camarilloRegistrationStatus(row),
    sex: liveHorseSex(row),
    age: row.dateOfBirth ? getHorseAgeYears(row.dateOfBirth) : null,
    colorName: typeof phenotype.colorName === 'string' ? phenotype.colorName : null,
    ...coatOf(phenotype),
    whitePattern: visibleWhitePattern(row),
    // The active grooming products as their lines alone: no points, dates or ids (Equoria-ool9i).
    groomingLines: groomingLines(row.tack, new Date()),
    dateOfBirth: row.dateOfBirth ?? null,
    temperament: row.temperament ?? null,
    showRecord,
    careTeam,
    traitDiscovery: traitDiscoveryOf(row, includeHiddenTraits === true),
    imageUrl: row.imageUrl ?? null,
    stats: publicStats(row),
    revealedTraits: {
      positive: Array.isArray(traits.positive) ? traits.positive : [],
      negative: Array.isArray(traits.negative) ? traits.negative : [],
    },
    displayedHealth: health.displayedHealth,
    feedHealth: health.feedHealth,
    bondScore: typeof row.bondScore === 'number' ? row.bondScore : null,
    breedId: row.breedId ?? null,
    disciplineScores: numbersOf(row.disciplineScores) ?? {},
    conformation: conformationOf(row),
    gaitScores: gaitsOf(row),
    currentTitle: row.currentTitle ?? null,
    titlePoints: row.titlePoints ?? 0,
    breedingValueBoost: row.breedingValueBoost ?? 0,
    // The first 24 foals; the rest come from /visit/offspring (Equoria-vdsgk.2).
    offspring: offspring.foals,
    offspringTotal: offspring.total,
    offspringNextCursor: offspring.pageInfo.nextCursor,
    sire: parentOf(row.sire),
    dam: parentOf(row.dam),
    owner: row.user ? { username: row.user.username } : null,
    isOwn: row.userId === viewerId,
    stud: studMode ? { mode: studMode, fee: row.studFee ?? 0 } : null,
    forSale: row.forSale === true,
    salePrice: row.forSale === true ? row.salePrice : null,
  };
}

/**
 * One page of a horse's show ledger for a visitor, or null when there is no
 * such horse (q205: the same rows and paging as the owner's ledger).
 *
 * @param {number} horseId
 * @param {{ skip: number, take: number }} page
 * @returns {Promise<{ rows: object[], total: number } | null>}
 */
export async function getHorseVisitShowResults(horseId, { skip, take }) {
  const horse = await prisma.horse.findUnique({ where: { id: horseId }, select: { id: true } });
  if (!horse) {
    return null;
  }
  return getHorseShowResults(horseId, { skip, take });
}

/**
 * One later page of a horse's foals, for owner and visitor alike, or null when there is no such
 * horse (Equoria-vdsgk.2): the same reader and facts as the first page.
 *
 * @param {number} horseId
 * @param {string|null} cursor
 * @returns {ReturnType<typeof getHorseFoalsPage>|Promise<null>}
 * @throws {InvalidCursorError}
 */
export function getHorseVisitFoals(horseId, cursor) {
  return prisma.$transaction(
    async tx => {
      const horse = await tx.horse.findUnique({ where: { id: horseId }, select: { id: true } });
      return horse ? getHorseFoalsPage(horseId, { cursor, client: tx }) : null;
    },
    // Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
    { isolationLevel: 'RepeatableRead', maxWait: 10_000 },
  );
}
