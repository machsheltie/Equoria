/**
 * Groom Assignment Handlers
 *
 * Equoria-8kuhf: extracted from groomController.mjs (god-file split to satisfy
 * the 800-line max-lines cap). Behavior, signatures, response shapes, and
 * route wiring are unchanged — groomController.mjs re-exports these so the
 * public import surface is identical.
 *
 * Handlers: getGroomAssignmentLogs. (assignGroom went with POST /grooms/assign,
 * groom consolidation #6, Equoria-s6cd0.)
 * (ensureDefaultAssignment was deleted: no foal is given a default groom, owner
 * ruling 2026-10-28, q153. getFoalAssignments went with GET
 * /grooms/assignments/:foalId, owner ruling 2026-10-28, q151, Equoria-a7f1p.)
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';

/**
 * GET /api/v1/grooms/:id/assignment-logs
 * Equoria-wb7z — Surface GroomAssignmentLog rows for a single groom so the
 * frontend can render assignment history (milestonesCompleted, xpGained per
 * past assignment). Ownership is enforced by route middleware.
 *
 * Equoria-iuh5v: the stored `traitsShaped` column is NOT selected. Its entries are
 * raw, possibly hidden, trait code names, and players never see code names (owner
 * ruling 2026-10-23) or hidden trait names (owner ruling 2026-10-19).
 */
export async function getGroomAssignmentLogs(req, res) {
  try {
    const { id } = req.params;
    const groomId = parseInt(id, 10);
    if (isNaN(groomId)) {
      return res.status(400).json({ success: false, message: 'Invalid groom ID' });
    }

    const logs = await prisma.groomAssignmentLog.findMany({
      where: { groomId },
      orderBy: { assignedAt: 'desc' },
      select: {
        id: true,
        groomId: true,
        horseId: true,
        assignedAt: true,
        unassignedAt: true,
        milestonesCompleted: true,
        xpGained: true,
        createdAt: true,
        updatedAt: true,
        horse: { select: { id: true, name: true } },
      },
      take: 50,
    });

    logger.info(
      `[groomController.getGroomAssignmentLogs] Retrieved ${logs.length} assignment logs for groom ${groomId}`,
    );

    return res.json({ success: true, logs });
  } catch (error) {
    logger.error(`[groomController.getGroomAssignmentLogs] Error: ${error.message}`);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve groom assignment logs',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error',
    });
  }
}
