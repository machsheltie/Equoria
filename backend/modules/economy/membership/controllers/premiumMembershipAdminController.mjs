/**
 * The Owner's Premium memberships (Equoria-hoawb.3): the HTTP layer over
 * premiumMembershipService.mjs. The Owner is the verified token subject. A refusal carries its
 * code: the page picks its own words by it and never shows the message.
 */

import logger from '../../../../utils/logger.mjs';
import { PremiumTokenRefusedError } from '../../services/premiumTokenLedgerService.mjs';
import { premiumLevels } from '../premiumLevels.mjs';
import {
  addPremiumMonths,
  changePremiumLevel,
  endPremium,
  givePremium,
  listPremiumMembers,
  PremiumRefusedError,
  readPlayerPremium,
} from '../services/premiumMembershipService.mjs';

const refuse = (res, status, message, code) =>
  res.status(status).json({ success: false, message, data: { code } });

const handle = (message, work) => async (req, res, next) => {
  try {
    const data = await work(req, { id: req.user.id, role: req.user.role });
    return res.status(200).json({ success: true, message, data });
  } catch (error) {
    // The wallet refuses too: a token day cannot be paid into a full wallet.
    if (error instanceof PremiumRefusedError || error instanceof PremiumTokenRefusedError) {
      logger.info(`[premiumMembershipAdmin] refused (${error.code}) for ${req.user.id}`);
      return refuse(res, error.statusCode, error.message, error.code);
    }
    return next(error);
  }
};

/** An id no account can have is answered like an unknown one; the database would fail on some. */
function playerIdOf(req) {
  const { userId } = req.params;
  if (!/^[\w-]{1,64}$/.test(userId)) {
    throw new PremiumRefusedError('playerNotFound');
  }
  return userId;
}

const isLevel = value => Number.isInteger(value) && Object.hasOwn(premiumLevels, value);
/** Too many is the service's answer, not a malformed request. */
const isMonths = value => Number.isInteger(value) && value >= 1;
/** The run as the page was given it, or null. `undefined` is neither. */
const isSeen = value =>
  value === null ||
  (typeof value === 'object' &&
    Number.isInteger(value.level) &&
    typeof value.startsAt === 'string' &&
    typeof value.endsAt === 'string' &&
    (value.lastChangeId === null || Number.isInteger(value.lastChangeId)));

const fieldChecks = { level: isLevel, months: isMonths, seen: isSeen };

/** Refuse a body whose `fields` are not all well formed. */
export const requireFields = fields => (req, res, next) =>
  fields.every(field => fieldChecks[field](req.body?.[field]))
    ? next()
    : refuse(res, 400, 'Invalid Premium change', 'invalidRequest');

export const getMembers = handle('Premium members retrieved', () => listPremiumMembers());

export const getPlayer = handle('Premium retrieved', req => readPlayerPremium(playerIdOf(req)));

const changed = (message, change, fields) =>
  handle(message, (req, actor) =>
    change({
      ...Object.fromEntries(fields.map(field => [field, req.body[field]])),
      actor,
      userId: playerIdOf(req),
    }),
  );

export const giveFields = ['level', 'months', 'seen'];
export const addFields = ['months', 'seen'];
export const levelFields = ['level', 'seen'];
export const endFields = ['seen'];

export const postGive = changed('Premium given', givePremium, giveFields);
export const postAddMonths = changed('Premium months added', addPremiumMonths, addFields);
export const postLevel = changed('Premium level changed', changePremiumLevel, levelFields);
export const postEnd = changed('Premium ended', endPremium, endFields);
