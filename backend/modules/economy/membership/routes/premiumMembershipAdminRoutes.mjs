/**
 * The Owner's Premium memberships (Equoria-hoawb.3). Mounted on adminRouter at
 * /api/v1/admin/premium-memberships, so authenticateToken, requireRole('admin'), the emailed staff
 * check-in and CSRF already apply. Only the Owner gives Premium (Q-DESK-1044), so that gate is
 * here. `seen` is { level, startsAt, endsAt, lastChangeId } as GET /:userId answered them, or null.
 *
 *   GET  /                    -> the levels and everyone with Premium now
 *   GET  /:userId             -> one player and their run; every POST answers the same
 *   POST /:userId/give        -> { level, months, seen }
 *   POST /:userId/add-months  -> { months, seen }
 *   POST /:userId/level       -> { level, seen }
 *   POST /:userId/end         -> { seen }
 */

import express from 'express';
import { requireRole, requireStaffCheckin } from '../../../../middleware/auth.mjs';
import { allowOnlyBodyFields } from '../../../../middleware/bodyFieldAllowList.mjs';
import {
  addFields,
  endFields,
  getMembers,
  getPlayer,
  giveFields,
  levelFields,
  postAddMonths,
  postEnd,
  postGive,
  postLevel,
  requireFields,
} from '../controllers/premiumMembershipAdminController.mjs';

const router = express.Router();

router.use(requireRole('owner'), requireStaffCheckin('owner'));

const change = (path, fields, handler) =>
  router.post(path, allowOnlyBodyFields(fields), requireFields(fields), handler);

router.get('/', getMembers);
router.get('/:userId', getPlayer);
change('/:userId/give', giveFields, postGive);
change('/:userId/add-months', addFields, postAddMonths);
change('/:userId/level', levelFields, postLevel);
change('/:userId/end', endFields, postEnd);

export default router;
