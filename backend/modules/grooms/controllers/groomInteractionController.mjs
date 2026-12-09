/**
 * Groom Interaction Handlers
 *
 * Equoria-8kuhf: extracted from groomController.mjs (god-file split to satisfy
 * the 800-line max-lines cap). Behavior, signatures, response shapes, and
 * route wiring are unchanged — groomController.mjs re-exports these so the
 * public import surface is identical.
 *
 * Handlers: getGroomHorseSynergyPreview. Grooming itself ("groom horse") is
 * groomCareController / groomCareService; recordInteraction was retired.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { revealedGrowthMatchesForHorse } from '../../../services/staffGrowthService.mjs';

/**
 * GET /api/v1/grooms/:groomId/horses/:horseId/synergy
 * 31D-4 (Equoria-ictn): what the player knows about how a groom gets on with a
 * horse, before assigning.
 *
 * Owner rulings Q-DESK-505 (2026-12-07) and Q-DESK-517 B (2026-12-08,
 * Equoria-t8i6m): a groom's personality is positive, neutral or negative for each
 * horse temperament, and each groom has hidden likes and dislikes; nothing about
 * fit, the personality included, shows until the groom's stars reveal it. So the
 * answer is only `known`: the groom's revealed likes and dislikes that bear on this
 * horse, in words (q164: never a number). The personality fit and the bond it gives
 * stay on the server; groom care is unchanged.
 * Old contracts: data.synergyModifier (0.25) and a '+25% bonding (...)' message;
 * then data.fit with the horse's temperament and the groom's personality.
 */
export async function getGroomHorseSynergyPreview(req, res) {
  try {
    const groomId = parseInt(req.params.groomId, 10);
    const horseId = parseInt(req.params.horseId, 10);

    if (Number.isNaN(groomId) || groomId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'groomId must be a positive integer',
      });
    }
    if (Number.isNaN(horseId) || horseId <= 0) {
      return res.status(400).json({
        success: false,
        message: 'horseId must be a positive integer',
      });
    }

    // Equoria-qkm70: the route's requireOwnership checks already refuse a groom or
    // horse that is not the caller's; scoping these reads to the caller too keeps
    // the hidden match private even if the handler is ever mounted without them.
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    const [groom, horse] = await Promise.all([
      prisma.groom.findFirst({
        where: { id: groomId, userId },
        select: { id: true },
      }),
      prisma.horse.findFirst({
        where: { id: horseId, userId },
        select: { id: true, temperament: true, breedId: true, epigeneticModifiers: true },
      }),
    ]);

    if (!groom) {
      return res.status(404).json({ success: false, message: 'Groom not found' });
    }
    if (!horse) {
      return res.status(404).json({ success: false, message: 'Horse not found' });
    }

    const known = await revealedGrowthMatchesForHorse(prisma, 'groom', groom.id, horse);
    return res.status(200).json({ success: true, data: { known } });
  } catch (error) {
    logger.error(`[groomController.getGroomHorseSynergyPreview] Error: ${error.message}`);
    return res.status(500).json({
      success: false,
      message: 'Failed to compute synergy preview',
    });
  }
}
