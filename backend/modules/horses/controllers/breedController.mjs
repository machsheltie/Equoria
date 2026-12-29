import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { AppError, ValidationError, NotFoundError, DatabaseError } from '../../../errors/index.mjs';
import { getCachedQuery } from '../../../utils/cacheHelper.mjs';

// Cache TTL constants (seconds)
const breedListTtl = 600; // 10 minutes — breed list rarely changes
const breedDetailTtl = 600; // 10 minutes — breed detail rarely changes
// Cache keys carry the profile shape version: v2 = camelCase profile keys
// (migration 20261022130000). Entries cached before that deploy hold the old
// snake_case shape and must not be served to the new frontend.
// v3: the list and detail carry no breedGeneticProfile (Equoria-9kakx, q292).
const breedCacheVersion = 'v3';

/**
 * Breed Controller
 * Handles CRUD operations for horse breeds
 */

// Create a new breed
export async function createBreed(req, res, next) {
  const { name, description } = req.body; // Added description

  try {
    // Check if breed name already exists (case-sensitive)
    const existingBreed = await prisma.breed.findFirst({
      where: { name }, // Prisma is case-sensitive by default for checks on PostgreSQL
    });

    if (existingBreed) {
      throw new ValidationError('Breed name already exists', 'name', name);
    }

    // Additional case-insensitive check
    const breeds = await prisma.breed.findMany({
      where: { name: { equals: name, mode: 'insensitive' } },
    });

    if (breeds.length > 0) {
      throw new ValidationError('Breed name already exists (case-insensitive)', 'name', name);
    }

    const newBreed = await prisma.breed.create({
      data: {
        name,
        description,
      },
    });

    logger.info(`Created new breed: ${newBreed.name} (ID: ${newBreed.id})`);

    res.status(201).json({
      success: true,
      data: newBreed,
      message: 'Breed created successfully',
    });
  } catch (error) {
    logger.error(`Error creating breed: ${error.message}`);

    // Forward operational AppErrors (e.g. the duplicate-name ValidationError
    // thrown above) UNCHANGED so the central handler maps them to their real
    // 4xx status. Without this, the DatabaseError fallback below re-wrapped a
    // 400 client-validation error into a 500 server error (Equoria-jv7ur).
    // Uses the cross-module-cache-safe marker check (see AppError.isAppError).
    if (AppError.isAppError(error)) {
      return next(error);
    }

    // Handle Prisma unique constraint errors (race between the existence check
    // above and the create — yields the same duplicate-name 400 semantics).
    if (error.code === 'P2002' && error.meta?.target?.includes('name')) {
      return next(new ValidationError('Breed name already exists', 'name', name));
    }

    next(new DatabaseError('Failed to create breed', error));
  }
}

// Get all breeds
export async function getAllBreeds(req, res, next) {
  try {
    // The list is a combobox/catalog endpoint: id, name and description only.
    // Equoria-refgs trimmed the whole breedGeneticProfile blob (1-3 MB for ~312
    // breeds) down to ratingProfiles; owner ruling 2026-10-29 q292 removed the
    // breed picker's stat bars, its only reader, so no part of the profile is
    // sent here at all (q274: a breed's odds never reach a player). This is
    // public, HTTP-cacheable reference data, so it is the same for every viewer.
    const breeds = await getCachedQuery(
      `breeds:${breedCacheVersion}:list:all`,
      () =>
        prisma.breed.findMany({
          orderBy: { name: 'asc' },
          select: { id: true, name: true, description: true },
        }),
      breedListTtl,
    );

    logger.info(`Retrieved ${breeds.length} breeds`);

    // Equoria-cmw85.28: public reference data, so HTTP caching is opted in.
    res.locals.cacheable = { maxAge: 300 };
    res.status(200).json({
      success: true,
      data: breeds,
      count: breeds.length,
    });
  } catch (error) {
    logger.error(`Error getting all breeds: ${error.message}`);
    next(new DatabaseError('Failed to retrieve breeds', error));
  }
}

// Get a single breed by ID
const conformationRegions = [
  'head',
  'neck',
  'shoulders',
  'back',
  'hindquarters',
  'legs',
  'hooves',
  'topline',
  'overallConformation',
];

/**
 * Get average conformation scores for all horses of a given breed.
 * Endpoint: GET /api/v1/breeds/:id/conformation-averages
 */
export async function getConformationAverages(req, res, next) {
  const { id } = req.params;

  try {
    const breedId = parseInt(id, 10);

    if (isNaN(breedId) || breedId <= 0) {
      throw new ValidationError('Invalid breed ID', 'id', id);
    }

    const breed = await prisma.breed.findUnique({
      where: { id: breedId },
      select: { id: true, name: true },
    });

    if (!breed) {
      throw new NotFoundError('Breed', breedId);
    }

    // Aggregate in PostgreSQL so each request reads one summary row instead of every horse.
    const regionSums = conformationRegions.map(
      region =>
        Prisma.sql`COALESCE(SUM(CASE WHEN jsonb_typeof("conformationScores" -> ${region}::text) = 'number' THEN ("conformationScores" ->> ${region}::text)::float8 ELSE 0 END), 0)::float8 AS ${Prisma.raw(`"${region}"`)}`,
    );
    const [summary] = await prisma.$queryRaw`
      SELECT
        COUNT(*)::int AS "horseCount",
        ${Prisma.join(regionSums, ',\n        ')}
      FROM "horses"
      WHERE "breedId" = ${breedId}
        AND jsonb_typeof("conformationScores") IN ('object', 'array')
    `;

    // Compute per-region averages in JS from DB sums; return 0 when no scored horses exist
    const count = summary?.horseCount ?? 0;
    const averages = Object.fromEntries(
      conformationRegions.map(region => [
        region,
        count > 0 ? Math.round((summary[region] / count) * 10) / 10 : 0,
      ]),
    );

    logger.info(
      `[breedController.getConformationAverages] breed ${breedId} (${breed.name}): ${count} horses`,
    );

    res.status(200).json({
      success: true,
      data: {
        breedId: String(breedId),
        breedName: breed.name,
        averages,
        horseCount: count,
      },
    });
  } catch (error) {
    logger.error(`Error getting conformation averages for breed ${id}: ${error.message}`);

    if (error instanceof ValidationError || error instanceof NotFoundError) {
      return next(error);
    }

    next(new DatabaseError('Failed to retrieve conformation averages', error));
  }
}

export async function getBreedById(req, res, next) {
  const { id } = req.params;

  try {
    const breedId = parseInt(id, 10);

    if (isNaN(breedId) || breedId <= 0) {
      throw new ValidationError('Invalid breed ID', 'id', id);
    }

    const breed = await getCachedQuery(
      `breeds:${breedCacheVersion}:detail:${breedId}`,
      () => prisma.breed.findUnique({ where: { id: breedId } }),
      breedDetailTtl,
    );

    if (!breed) {
      throw new NotFoundError('Breed', breedId);
    }

    logger.info(`Retrieved breed: ${breed.name} (ID: ${breed.id})`);

    // Equoria-cmw85.28: public reference data, so HTTP caching is opted in.
    res.locals.cacheable = { maxAge: 300 };
    // Owner rulings 2026-10-29 (q274, q292; Equoria-9kakx): the breed's genetic
    // profile (colour, shade, marking and temperament odds, stat ranges) stays on
    // the server. Public, HTTP-cacheable, so the same for every viewer.
    const { breedGeneticProfile: _profile, ...publicBreed } = breed;
    res.status(200).json({
      success: true,
      data: publicBreed,
    });
  } catch (error) {
    logger.error(`Error getting breed by id ${id}: ${error.message}`);

    if (error instanceof ValidationError || error instanceof NotFoundError) {
      return next(error);
    }

    next(new DatabaseError('Failed to retrieve breed', error));
  }
}
