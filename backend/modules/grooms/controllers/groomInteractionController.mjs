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
import { getTemperamentGroomFit } from '../../horses/index.mjs';

/**
 * GET /api/grooms/:groomId/horses/:horseId/synergy
 * 31D-4 (Equoria-ictn): preview temperament-groom synergy for a groom/horse pair,
 * so the UI can render a chip BEFORE assigning.
 *
 * Owner ruling Q-DESK-505 (2026-12-07, Equoria-tj2j9) with q164 (words, not
 * numbers): the answer is the pairing's fit as a word ('positive', 'neutral' or
 * 'negative') with the horse's temperament and the groom's personality. The bond
 * modifier stays on the server, and the groom's hidden likes and dislikes (its
 * staff growth items, revealed only as its stars rise) are not read here at all.
 * Old contract: data.synergyModifier (0.25) and a '+25% bonding (...)' message.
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
        select: { id: true, name: true, personality: true },
      }),
      prisma.horse.findFirst({
        where: { id: horseId, userId },
        select: { id: true, name: true, temperament: true },
      }),
    ]);

    if (!groom) {
      return res.status(404).json({ success: false, message: 'Groom not found' });
    }
    if (!horse) {
      return res.status(404).json({ success: false, message: 'Horse not found' });
    }

    return res.status(200).json({
      success: true,
      data: {
        fit: getTemperamentGroomFit(horse.temperament, groom.personality),
        temperament: horse.temperament || null,
        personality: groom.personality || null,
      },
    });
  } catch (error) {
    logger.error(`[groomController.getGroomHorseSynergyPreview] Error: ${error.message}`);
    return res.status(500).json({
      success: false,
      message: 'Failed to compute synergy preview',
    });
  }
}
