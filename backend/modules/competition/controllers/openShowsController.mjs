/**
 * GET /api/competition (and /api/v1/competition via the v1 mount)
 * List shows that are currently open for entry. Used by the frontend
 * CompetitionBrowserPage which renders cards from this response.
 *
 * Equoria-nj0y triage: this list endpoint was missing and the frontend
 * `competitionsApi.list()` call was 404'ing, leaving the browser in
 * permanent loading state and breaking the broader E2E specs that wait
 * for filter controls. The shape here matches the Competition type the
 * client expects (id, name, discipline, dates, fee, prize, status).
 *
 * Moved out of competitionRoutes.mjs with its keyset pagination
 * (Equoria-cmw85.19): ?cursor continues a list, ?page / ?limit keep working, and
 * the page/total envelope gains `pageInfo`. ?level=N lists only the shows open
 * to that level (Equoria-i33ow).
 */

import { teamShowType } from '../../../constants/teamEvents.mjs';
import logger from '../../../utils/logger.mjs';
import {
  InvalidCursorError,
  buildPaginatedResponse,
  parsePaginationParams,
} from '../../../utils/paginationHelper.mjs';
import { listShowsPaginated } from '../services/competitionRouteQueries.mjs';
import { maxHorseLevel } from '../rules/competitionLevels.mjs';
import { majorEventClasses } from '../rules/competitionRewards.mjs';
import { competitionDisciplines } from '../rules/disciplineRules.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';

const msPerHour = 3_600_000;
const validShowTypes = new Set(['ridden', 'conformation', 'parade']);
const validDateRanges = new Set(['closing', 'today', 'week', 'month']);
const validEntryFees = new Set(['free', 'under100', 'range', 'over500']);
const validPrizes = new Set(['none', 'under1000', 'range', 'over5000']);

function disciplineToken(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
}

const disciplineByToken = new Map(
  competitionDisciplines.map(name => [disciplineToken(name), name]),
);

function readOptionalStringQuery(raw, fieldName) {
  if (raw === undefined) {
    return { text: null, error: null };
  }
  if (typeof raw !== 'string') {
    return { text: null, error: `${fieldName} must be a single string value` };
  }
  const trimmed = raw.trim();
  return { text: trimmed === '' ? null : trimmed, error: null };
}

/**
 * The optional ?level= search (Equoria-i33ow, owner request 2026-10-28). A
 * show's level is its advertised bracket (levelMin..levelMax; a hosted show
 * runs one level). Horse levels run 1 to 20, so the search takes a whole level
 * in that range and keeps the open shows whose bracket holds it.
 *
 * @returns {{ level: number|null, error: string|null }}
 */
function parseLevelQuery(raw) {
  if (raw === undefined) {
    return { level: null, error: null };
  }
  const text = typeof raw === 'string' ? raw.trim() : '';
  const level = /^\d+$/.test(text) ? Number(text) : NaN;
  if (!Number.isInteger(level) || level < 1 || level > maxHorseLevel) {
    return { level: null, error: `Level must be a whole number from 1 to ${maxHorseLevel}` };
  }
  return { level, error: null };
}

function parseShowTypeQuery(raw) {
  const { text, error } = readOptionalStringQuery(raw, 'showType');
  if (error || text === null) {
    return { showType: null, error };
  }
  const normalized = text.toLowerCase();
  if (normalized === 'all') {
    return { showType: null, error: null };
  }
  if (!validShowTypes.has(normalized)) {
    return { showType: null, error: 'showType must be one of: ridden, conformation, parade' };
  }
  return { showType: normalized, error: null };
}

function parseDisciplineQuery(raw) {
  const { text, error } = readOptionalStringQuery(raw, 'discipline');
  if (error || text === null) {
    return { discipline: null, slug: null, error };
  }
  const token = disciplineToken(text);
  if (token === 'all') {
    return { discipline: null, slug: null, error: null };
  }
  const canonical = disciplineByToken.get(token);
  if (!canonical) {
    return { discipline: null, slug: null, error: 'Invalid discipline filter' };
  }
  return { discipline: canonical, slug: token, error: null };
}

function parseDateRangeQuery(raw) {
  const { text, error } = readOptionalStringQuery(raw, 'dateRange');
  if (error || text === null) {
    return { dateRange: null, error };
  }
  const normalized = text.toLowerCase();
  if (normalized === 'all') {
    return { dateRange: null, error: null };
  }
  if (!validDateRanges.has(normalized)) {
    return { dateRange: null, error: 'dateRange must be one of: closing, today, week, month' };
  }
  return { dateRange: normalized, error: null };
}

function parseEntryFeeQuery(raw) {
  const { text, error } = readOptionalStringQuery(raw, 'entryFee');
  if (error || text === null) {
    return { entryFee: null, error };
  }
  const normalized = text.toLowerCase();
  if (normalized === 'all') {
    return { entryFee: null, error: null };
  }
  if (!validEntryFees.has(normalized)) {
    return { entryFee: null, error: 'entryFee must be one of: free, under100, range, over500' };
  }
  return { entryFee: normalized, error: null };
}

function parsePrizeQuery(raw) {
  const { text, error } = readOptionalStringQuery(raw, 'prize');
  if (error || text === null) {
    return { prize: null, error };
  }
  const normalized = text.toLowerCase();
  if (normalized === 'all') {
    return { prize: null, error: null };
  }
  if (!validPrizes.has(normalized)) {
    return { prize: null, error: 'prize must be one of: none, under1000, range, over5000' };
  }
  return { prize: normalized, error: null };
}

function parseUnenteredOnlyQuery(raw) {
  const { text, error } = readOptionalStringQuery(raw, 'unenteredOnly');
  if (error || text === null) {
    return { unenteredOnly: false, error };
  }
  const normalized = text.toLowerCase();
  if (normalized === 'true') {
    return { unenteredOnly: true, error: null };
  }
  if (normalized === 'false') {
    return { unenteredOnly: false, error: null };
  }
  return { unenteredOnly: false, error: 'unenteredOnly must be "true" or "false"' };
}

function buildDateRangeCondition(dateRange, now = new Date()) {
  if (dateRange === 'closing') {
    return { gt: now, lte: new Date(now.getTime() + 24 * msPerHour) };
  }
  const todayIdx = gameDayIndex(now);
  if (dateRange === 'today') {
    return { gt: now, lt: startOfGameDayIndex(todayIdx + 1) };
  }
  if (dateRange === 'week') {
    return { gt: now, lt: startOfGameDayIndex(todayIdx + 7) };
  }
  return { gt: now, lt: startOfGameDayIndex(todayIdx + 30) };
}

function buildEntryFeeFilter(entryFee) {
  switch (entryFee) {
    case 'free':
      return 0;
    case 'under100':
      return { gt: 0, lt: 100 };
    case 'range':
      return { gte: 100, lte: 500 };
    case 'over500':
      return { gt: 500 };
    default:
      return undefined;
  }
}

function buildPrizeFilter(prize) {
  switch (prize) {
    case 'none':
      return 0;
    case 'under1000':
      return { gt: 0, lt: 1000 };
    case 'range':
      return { gte: 1000, lte: 5000 };
    case 'over5000':
      return { gt: 5000 };
    default:
      return undefined;
  }
}

export async function listOpenShows(req, res) {
  try {
    const { page, limit, skip } = parsePaginationParams(req, { defaultLimit: 20, maxLimit: 100 });
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : null;

    const { level, error: levelError } = parseLevelQuery(req.query.level);
    const { showType, error: showTypeError } = parseShowTypeQuery(req.query.showType);
    const {
      discipline,
      slug: disciplineSlug,
      error: disciplineError,
    } = parseDisciplineQuery(req.query.discipline);
    const { dateRange, error: dateRangeError } = parseDateRangeQuery(req.query.dateRange);
    const { entryFee, error: entryFeeError } = parseEntryFeeQuery(req.query.entryFee);
    const { prize, error: prizeError } = parsePrizeQuery(req.query.prize);
    const { unenteredOnly, error: unenteredOnlyError } = parseUnenteredOnlyQuery(
      req.query.unenteredOnly,
    );

    const validationError =
      levelError ||
      showTypeError ||
      disciplineError ||
      dateRangeError ||
      entryFeeError ||
      prizeError ||
      unenteredOnlyError;
    if (validationError) {
      return res.status(400).json({ success: false, message: validationError });
    }

    const andConditions = [];
    // Club team events are entered as a team, never from this list (Equoria-t6jpd.8).
    const where = { status: 'open', showType: { not: teamShowType } };
    if (level !== null) {
      where.levelMin = { lte: level };
      where.levelMax = { gte: level };
    }
    if (showType !== null) {
      where.showType = showType;
    }
    if (discipline !== null) {
      const variants =
        discipline.toLowerCase() === disciplineSlug ? [discipline] : [discipline, disciplineSlug];
      where.discipline = { in: variants, mode: 'insensitive' };
    }
    if (entryFee !== null) {
      where.entryFee = buildEntryFeeFilter(entryFee);
    }
    if (prize !== null) {
      where.prize = buildPrizeFilter(prize);
    }
    if (prize === 'none') {
      // A major event stores no prize because its entry fees are the prize (Q-DESK-1062).
      where.prestigeEventClass = { notIn: [...majorEventClasses] };
    }
    if (dateRange !== null) {
      const dateCond = buildDateRangeCondition(dateRange);
      andConditions.push({
        OR: [{ closeDate: dateCond }, { closeDate: null, runDate: dateCond }],
      });
    }
    if (unenteredOnly) {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }
      // Hide shows the player entered and shows any horse the player now
      // owns is already in, whoever entered it: the search follows the
      // horse after a mid-window sale (owner ruling Q-DESK-512 B,
      // Equoria-62nke). The seller keeps the entry and its result (q256).
      andConditions.push({
        entries: {
          none: {
            OR: [{ userId }, { horse: { userId } }],
          },
        },
      });
    }
    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const { shows, total, pageInfo } = await listShowsPaginated({
      where,
      skip,
      limit,
      cursor,
    });

    return buildPaginatedResponse(res, shows, { page, limit, total }, {}, { pageInfo });
  } catch (error) {
    if (error instanceof InvalidCursorError) {
      return res.status(400).json({ success: false, message: error.message });
    }
    logger.error(`[competitionRoutes.GET /] Error listing competitions: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'Failed to load competitions',
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal error',
    });
  }
}
