/**
 * FoalController
 *
 * Extracted from inline route handlers in foalRoutes.mjs.
 * Validation middleware (express-validator) and ownership checks remain in foalRoutes.mjs.
 *
 * Routes:
 *   GET  /api/foals/:foalId               — get foal record (basic)
 *   GET  /api/foals/:foalId/development   — get foal development data
 *   GET  /api/foals/:foalId/activities    — get foal activity log
 *
 * The former POST /reveal-traits handler was removed (Equoria-gu8jk; owner
 * ruling 2026-10-20: players must never write traits for themselves — traits
 * will be activated by grooms, not a player button).
 *
 * Player handlers that set a day, bond or activity were removed. Grooms do
 * foal enrichment and there is no graduation (Equoria-mwjst, Equoria-fr2kg).
 *
 * No response carries a named life stage (newborn / weanling / yearling /
 * twoYearOld): Equoria-fr2kg Q5, owner ruling 2026-10-15 — the named life
 * stages are not part of the design.
 */

import { validationResult } from 'express-validator';
// Equoria-pq3oi: foalModel moved into the horses module; this cross-module
// (breeding → horses) import now routes through the horses public-API barrel.
import { getFoalDevelopment, isFoalByBirthDate } from '../../horses/index.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { publicTraitModifiers } from '../../traits/index.mjs';
import { can } from '../../staff/index.mjs';
import { getHorseAgeDays } from '../../../utils/horseAge.mjs';
import logger from '../../../utils/logger.mjs';
import AppError from '../../../errors/AppError.mjs';

/**
 * GET /api/foals/:foalId/development
 * Get foal development data including current status and activity history
 */
export async function getFoalDevelopmentHandler(req, res) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array(),
      });
    }

    const { foalId } = req.params;
    logger.info(`[foalController] GET /api/foals/${foalId}/development`);

    // Reading a foal never assigns it a groom (owner ruling 2026-10-28, q153).
    const developmentData = await getFoalDevelopment(foalId, req.user.id);

    res.json({ success: true, data: developmentData });
  } catch (error) {
    logger.error(`[foalController] GET /api/foals/:foalId/development error: ${error.message}`);
    // Equoria-4xwyi: TYPE-based 404 detection. getFoalDevelopment throws a typed
    // AppError(404) for the missing-foal case. The `'not a foal'` (wrong-state)
    // case stays a plain Error and is still mapped to 404 by the retained string
    // branch — converting that status is out of scope. Fail-closed: any other
    // error (e.g. a future ERR_MODULE_NOT_FOUND import failure) is NOT string-
    // matched into a misleading 404; it surfaces loudly as 500.
    if (AppError.isAppError(error) && error.statusCode === 404) {
      return res.status(404).json({ success: false, message: error.message, status: error.status });
    }
    if (error.message.includes('not a foal')) {
      return res.status(404).json({ success: false, message: error.message });
    }
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

/**
 * GET /api/foals/:foalId
 * Get foal basic record. Ownership middleware already attached the horse to req.foal.
 * Returns 404 once the horse is no longer a foal (game age 3+ / 21+ real days;
 * Equoria-oey96.16).
 *
 * Equoria-149w
 */
export async function getFoalHandler(req, res) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array(),
      });
    }

    const { foalId } = req.params;
    logger.info(`[foalController] GET /api/foals/${foalId}`);

    // requireOwnership attached the horse to req.foal
    const foal = req.foal;
    if (!foal) {
      return res.status(404).json({ success: false, message: 'Foal not found' });
    }

    // Reject horses no longer foals (game age 3+ / 21 real days; Equoria-oey96.16).
    const now = new Date();
    if (!isFoalByBirthDate(foal.dateOfBirth, now)) {
      return res
        .status(404)
        .json({ success: false, message: 'Horse is not a foal (age 3 or older)' });
    }

    res.json({
      success: true,
      data: {
        id: foal.id,
        name: foal.name,
        sex: foal.sex,
        dateOfBirth: foal.dateOfBirth,
        ageInDays: getHorseAgeDays(foal.dateOfBirth, now),
        sireId: foal.sireId,
        damId: foal.damId,
        userId: foal.userId,
        breedId: foal.breedId,
        bondScore: foal.bondScore,
        // Unrevealed hidden traits are never named (Equoria-6dace), except to
        // the game owner (Equoria-w4bvy).
        epigeneticModifiers: publicTraitModifiers(foal.epigeneticModifiers, {
          includeHidden: can(req.user, 'traits.hidden.view'),
        }),
      },
    });
  } catch (error) {
    logger.error(`[foalController] GET /api/foals/:foalId error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

/**
 * GET /api/foals/:foalId/activities
 * Return the foal's activity log (most-recent-first).
 *
 * Equoria-sqvy
 */
export async function getFoalActivitiesHandler(req, res) {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: errors.array(),
      });
    }

    const { foalId } = req.params;
    const parsedFoalId = parseInt(foalId, 10);
    logger.info(`[foalController] GET /api/foals/${foalId}/activities`);

    const activities = await prisma.foalActivity.findMany({
      where: { foalId: parsedFoalId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    // The player-run stage-activity list and the named age stage that used to
    // ride along here were removed (Equoria-fr2kg, Equoria-fr2kg Q5).
    // Owner ruling Q-DESK-540 A (2026-12-08, Equoria-tj2j9): each grooming's bond
    // change is not sent; it would show a groom's hidden like or dislike before the
    // stars reveal it. Old contract: data[].bondingChange.
    res.json({
      success: true,
      data: activities.map(a => ({
        id: a.id,
        day: a.day,
        activityType: a.activityType,
        activity: a.activityType, // alias for frontend FoalActivity.activity
        outcome: a.outcome,
        description: a.description,
        createdAt: a.createdAt,
      })),
    });
  } catch (error) {
    logger.error(`[foalController] GET /api/foals/:foalId/activities error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}
