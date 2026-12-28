/**
 * Outage time-back: the two clocks kept on a horse's tack (Equoria-4d2a9,
 * docs/features/admin-time-back.md) — when Glitter Spray was used
 * (`tack.glitterSpray.sprayedAt`) and when each grooming product was
 * (`tack.groomingProducts.<key>.usedAt`). Both are past events (rule 1), so a
 * horse keeps the days it had left before a show whose closing date moved.
 * `tack.herb.givenOn` is a day's name, not a clock, and never moves.
 *
 * The rulebook (timeBackRules.mjs) moves whole columns; these live inside one JSON
 * column, so they are moved and restored here. Only a value that reads as a time is
 * touched. A horse is written only while the time-back holds it and its owner's
 * account: an equip writes the whole tack back under that account alone.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { isPlainObject } from '../../../utils/copyOnWriteRewrite.mjs';

/** The keys the time-back summary counts the two clocks under. */
const sprayKey = 'Horse.tack.glitterSpray';
const productKey = 'Horse.tack.groomingProducts';

/** The change rows' field names: the path inside `tack`, under its column's name. */
const sprayField = 'tack.glitterSpray.sprayedAt';
const productPrefix = 'tack.groomingProducts.';
const productSuffix = '.usedAt';

/** A horse (alias h) whose tack holds either record. */
const holdsTackClock = Prisma.sql`jsonb_typeof(h."tack") = 'object'
  AND (h."tack" ? 'glitterSpray' OR h."tack" ? 'groomingProducts')`;

/**
 * The players (alias u) an apply may write a tack clock for, for its one
 * ascending-id account pass (lockApplyAccountsTx).
 */
export const tackClockPlayers = () => Prisma.sql`u."id" IN (
  SELECT h."userId" FROM "horses" h WHERE h."userId" IS NOT NULL AND ${holdsTackClock})`;

const pathOfField = field =>
  field === sprayField
    ? ['glitterSpray', 'sprayedAt']
    : ['groomingProducts', field.slice(productPrefix.length, -productSuffix.length), 'usedAt'];

const summaryKeyOf = field => (field === sprayField ? sprayKey : productKey);

/** The field names of the clocks a tack may hold. */
function clockFields(tack) {
  const products = isPlainObject(tack?.groomingProducts) ? Object.keys(tack.groomingProducts) : [];
  return [sprayField, ...products.map(key => `${productPrefix}${key}${productSuffix}`)];
}

const valueAt = (tack, path) =>
  path.reduce((node, part) => (isPlainObject(node) ? node[part] : undefined), tack);

/** A copy of `tack` with the value at `path`, which it already holds, replaced. */
const withValueAt = (tack, [head, ...rest], value) => ({
  ...tack,
  [head]: rest.length === 0 ? value : withValueAt(tack[head], rest, value),
});

/** Rule 1 for one stored time: its new text, or null when it stays or is not a time. */
function movedTime(value, { start, end, pauseMs }) {
  if (typeof value !== 'string') {
    return null;
  }
  const at = new Date(value).getTime();
  if (Number.isNaN(at) || at >= end.getTime()) {
    return null;
  }
  return new Date(at <= start.getTime() ? at + pauseMs : end.getTime()).toISOString();
}

/** What a time-back over `window` does to one tack: the changes and the tack after them. */
function movesFor(tack, window) {
  let next = tack;
  const changes = [];
  for (const field of clockFields(tack)) {
    const path = pathOfField(field);
    const oldValue = valueAt(tack, path);
    const newValue = movedTime(oldValue, window);
    if (newValue !== null) {
      next = withValueAt(next, path, newValue);
      changes.push({ field, oldValue, newValue });
    }
  }
  return { tack: next, changes };
}

/** How many of `changes` fall under each of the two summary keys. */
const countByKey = changes => ({
  [sprayKey]: changes.filter(c => c.field === sprayField).length,
  [productKey]: changes.filter(c => c.field !== sprayField).length,
});

const writeTackTx = (tx, horseId, tack) =>
  tx.$executeRaw`UPDATE "horses" SET "tack" = ${JSON.stringify(tack)}::jsonb WHERE "id" = ${horseId}`;

/** How many spray and product dates an apply would move now (preview; reads only). */
export async function countTackClocks(client, window) {
  const rows = await client.$queryRaw`
    SELECT h."tack" FROM "horses" h WHERE h."userId" IS NOT NULL AND ${holdsTackClock}`;
  return countByKey(rows.flatMap(row => movesFor(row.tack, window).changes));
}

/**
 * Move and record the tack clocks, on the horses already held and only where the
 * owner's account is held too: a horse sold to another account while apply waited
 * for the accounts keeps its dates.
 *
 * @param {object} tx
 * @param {number} timeBackId
 * @param {{ start: Date, end: Date, pauseMs: number }} window
 * @param {number[]} heldHorseIds - from lockHorsesForApplyTx
 * @param {Set<string>} lockedAccounts - from lockApplyAccountsTx
 * @returns {Promise<Record<string, number>>} values moved, by summary key
 */
export async function moveTackClocksTx(tx, timeBackId, window, heldHorseIds, lockedAccounts) {
  const rows = await tx.$queryRaw`
    SELECT h."id", h."tack" FROM "horses" h
    WHERE h."id" = ANY(${heldHorseIds}::int[])
      AND h."userId" = ANY(${[...lockedAccounts]}::text[])
      AND ${holdsTackClock}
    ORDER BY h."id"`;
  const recorded = [];
  for (const row of rows) {
    const { tack, changes } = movesFor(row.tack, window);
    if (changes.length > 0) {
      await writeTackTx(tx, row.id, tack);
      recorded.push(
        ...changes.map(change => ({
          timeBackId,
          tableName: 'horses',
          rowId: String(row.id),
          ...change,
        })),
      );
    }
  }
  if (recorded.length > 0) {
    await tx.timeBackChange.createMany({ data: recorded });
  }
  return countByKey(recorded);
}

/**
 * Undo the tack clocks: put each recorded time back only where the tack still holds
 * what the time-back wrote. The horses and their owners' accounts are already held
 * (lockHorsesForUndoTx, lockUndoAccountsTx); one sold to another account while undo
 * waited is left as it is.
 *
 * @returns {Promise<Record<string, { restored: number, skipped: number, skippedRows: string[] }>>}
 */
export async function restoreTackClocksTx(tx, timeBackId, lockedAccounts) {
  const changes = await tx.timeBackChange.findMany({
    where: { timeBackId, tableName: 'horses', field: { startsWith: 'tack.' } },
    orderBy: [{ rowId: 'asc' }, { field: 'asc' }],
    select: { rowId: true, field: true, oldValue: true, newValue: true },
  });
  const rows = await tx.$queryRaw`
    SELECT h."id", h."tack" FROM "horses" h
    WHERE h."id" = ANY(${changes.map(c => Number(c.rowId))}::int[])
      AND h."userId" = ANY(${[...lockedAccounts]}::text[])`;
  const tacks = new Map(rows.map(row => [String(row.id), row.tack]));
  const written = new Set();
  const restored = [];
  const skipped = [];
  for (const change of changes) {
    const path = pathOfField(change.field);
    const tack = tacks.get(change.rowId);
    if (valueAt(tack, path) === change.newValue) {
      tacks.set(change.rowId, withValueAt(tack, path, change.oldValue));
      written.add(change.rowId);
      restored.push(change);
    } else {
      skipped.push(change);
    }
  }
  for (const rowId of written) {
    await writeTackTx(tx, Number(rowId), tacks.get(rowId));
  }
  return Object.fromEntries(
    [sprayKey, productKey].map(key => {
      const under = list => list.filter(c => summaryKeyOf(c.field) === key);
      return [
        key,
        {
          restored: under(restored).length,
          skipped: under(skipped).length,
          skippedRows: [...new Set(under(skipped).map(c => c.rowId))].slice(0, 50),
        },
      ];
    }),
  );
}
