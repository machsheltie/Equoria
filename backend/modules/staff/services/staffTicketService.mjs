/**
 * Staff ticket service (Equoria-puj1e.1, Task 6)
 *
 * Moderators file tickets for the admin. Every write is one transaction that
 * also creates the in-game notifications and the staff action-log entry.
 * Filing also queues each admin's email in that transaction (STAFF-CR-10,
 * ticketEmailOutbox.mjs); after commit the bells are finalized and a delivery
 * is kicked without being awaited, so a slow or dead mail server never delays
 * the response or costs the ticket, and a lost delivery is retried by the
 * scheduled outbox job.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import AppError from '../../../errors/AppError.mjs';
import { assertActionableTarget, hasCapability, rolesWithCapability } from '../capabilities.mjs';
import { recordStaffActionTx } from './staffActionLogService.mjs';
import { olderThan, pageOf } from './staffTicketCursor.mjs';
import { enqueueTicketEmailsTx, kickTicketEmails } from './ticketEmailOutbox.mjs';

export const listLimit = 100;
/** Replies per thread page (STAFF-CR-09). */
export const replyPageSize = 50;
const maxInt4 = 2147483647;

/** A positive int4 written plainly (no sign, no leading zero), else null. */
export const parseTicketId = raw =>
  typeof raw === 'string' && /^[1-9]\d{0,9}$/.test(raw) && Number(raw) <= maxInt4
    ? Number(raw)
    : null;

const seesAll = staff => hasCapability(staff.role, 'ticket.resolve');

/**
 * A moderator sees only tickets they filed. An erased filer leaves filedById
 * null (Equoria-2yugk); such a ticket is visible only to ticket.resolve
 * holders, so the moderator filter must never be widened or dropped.
 */
function ownedBy(staff) {
  if (typeof staff.id !== 'string' || staff.id === '') {
    // Prisma drops an undefined filter, which would widen to every ticket.
    throw new Error('[staff] a ticket query needs the staff account id');
  }
  return { filedById: staff.id };
}

/**
 * Whether the filer should still hear about their ticket (STAFF-CR-11): only
 * while their current role can file tickets. The role is read under a share
 * lock, so a demotion either committed before and is seen here, or waits for
 * this transaction and then deletes the bell it leaves.
 *
 * `writerId`: the account the caller's reply will name as its author, locked
 * with the filer, lowest id first (the order of lockTicketAccounts). Saving
 * the reply holds that account, so a filer taken only afterwards would come
 * out of order: a deadlock with a time-back (Equoria-qtkfo). It is locked only
 * as the save itself locks it, FOR KEY SHARE, so a payment on the writer's own
 * account does not hold up the reply. A writer who is the filer is locked
 * once, FOR SHARE.
 */
async function filerStillStaff(tx, filedById, writerId = filedById) {
  if (filedById === null) {
    // An erased filer has no one to tell.
    return false;
  }
  let filer;
  // One statement an account: a single one would lock both at one strength.
  for (const id of [...new Set([filedById, writerId])].sort()) {
    if (id === filedById) {
      [filer] = await tx.$queryRaw`SELECT role FROM "User" WHERE id = ${id} FOR SHARE`;
    } else {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR KEY SHARE`;
    }
  }
  return Boolean(filer) && hasCapability(filer.role, 'ticket.file');
}

const resolverRoles = [...rolesWithCapability('ticket.resolve')];

/**
 * Lock the accounts a filing or a filer's reply touches, before its first
 * write: the given ids (the writer, and the player a ticket names) and
 * everyone who resolves tickets, the admins and the owner (Equoria-4tleh),
 * whose bells and emails it then creates.
 *
 * FOR SHARE conflicts with every role change and every delete (Equoria-eo4hx).
 * One already in flight is waited for and the row read again: a resolver no
 * longer staff, or an account gone, is left out, instead of a staff-only bell
 * for a demoted player (STAFF-CR-11) or a foreign-key failure. One that starts
 * later waits for this write to commit, so a demotion's cleanup sees the bell.
 * (FOR KEY SHARE, used before, let a role-only update pass.)
 *
 * One pass in ascending id order, compared code unit by code unit (COLLATE
 * "C", the order of lockUserRowsTx and the time-back), so this never holds one
 * account while waiting for an earlier one; the bells, emails, ticket and log
 * rows inserted afterwards only re-take weaker locks on rows already held.
 */
async function lockTicketAccounts(tx, ids) {
  const rows = await tx.$queryRaw`
    SELECT id, role, email, "emailVerified" FROM "User"
    WHERE id = ANY(${ids}) OR role = ANY(${resolverRoles})
    ORDER BY id COLLATE "C" FOR SHARE`;
  return {
    byId: id => rows.find(row => row.id === id) ?? null,
    resolvers: rows.filter(row => resolverRoles.includes(row.role)),
  };
}

/** Tickets a moderator did not file read as missing, not forbidden. */
const visibleWhere = (staff, id) => (seesAll(staff) ? { id } : { id, ...ownedBy(staff) });

const notFound = () => ({ error: 'notFound' });

function finalizeAll(notes) {
  for (const { userId, type, payload } of notes) {
    finalizeNotificationAfterCommit(userId, type, payload);
  }
}

const noPlayer = { error: 'noPlayer' };
const notAPlayer = { error: 'notAPlayer' };
const nameIdDisagree = { error: 'nameIdMismatch' };
const noTarget = { error: 'noTarget' };

/**
 * The player a ticket names, by ID, by username, or by both. Usernames match
 * exactly as stored (the same findUnique rule the staff roles lookup uses).
 * Unknown name and unknown ID give the same refusal.
 *
 * Returns the player's id, unchecked; playerRefusal judges the locked row.
 */
async function findPlayer(tx, { targetId, targetUsername }) {
  const [byId, byName] = await Promise.all([
    targetId ? tx.user.findUnique({ where: { id: targetId }, select: { id: true } }) : null,
    targetUsername
      ? tx.user.findUnique({ where: { username: targetUsername }, select: { id: true } })
      : null,
  ]);
  if ((targetId && !byId) || (targetUsername && !byName)) {
    return noPlayer;
  }
  if (byId && byName && byId.id !== byName.id) {
    return nameIdDisagree;
  }
  return { id: (byId ?? byName).id };
}

/**
 * Players only (owner ruling 2026-10-13, STAFF-CR-02): the filer, another
 * moderator and the admin are refused by the shared actionable-target rule,
 * whichever way they were named. `locked` is the row lockTicketAccounts read
 * under its share lock, so a promotion either committed first and is seen, or
 * waits for this filing. Returns a refusal, or null.
 */
function playerRefusal(staff, locked) {
  if (!locked) {
    return noPlayer;
  }
  try {
    assertActionableTarget({ actorId: staff.id, targetUser: locked });
  } catch (error) {
    if (error instanceof AppError) {
      return notAPlayer;
    }
    throw error;
  }
  return null;
}

/**
 * The authoritative row for each non-player target (STAFF-CR-07), read under
 * FOR KEY SHARE (STAFF-RR-03): a delete already in flight is waited for and
 * then seen as gone, and a delete that starts later waits for the filing.
 *
 * Read only once the accounts are locked: every action on a player's horse,
 * show or post takes the player's account first, then the thing, so the other
 * way round was a deadlock with one on the filer's own (Equoria-qtkfo).
 */
const lockedTargetRow = {
  horse: (tx, id) => tx.$queryRaw`SELECT id FROM horses WHERE id = ${id} FOR KEY SHARE`,
  show: (tx, id) => tx.$queryRaw`SELECT id FROM shows WHERE id = ${id} FOR KEY SHARE`,
  post: (tx, id) => tx.$queryRaw`SELECT id FROM "ForumPost" WHERE id = ${id} FOR KEY SHARE`,
};

/**
 * The horse, show or forum post a ticket names, as the query that locks and
 * reads its row. Its ID is a positive integer written plainly; anything else
 * is null here, before any account is locked (Equoria-qtkfo), and gets the
 * same noTarget as an ID with no row, so the answer never says which.
 */
function targetQuery(targetType, targetId) {
  const lockRow = lockedTargetRow[targetType];
  if (!lockRow) {
    throw new Error(`[staff] unknown ticket target type: ${targetType}`);
  }
  const id = parseTicketId(targetId);
  return id === null ? null : tx => lockRow(tx, id);
}

/** Attach each user-targeted ticket's current username in one query. */
async function withTargetUsernames(tickets) {
  const ids = [...new Set(tickets.filter(t => t.targetType === 'user').map(t => t.targetId))];
  const rows = ids.length
    ? await prisma.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, username: true },
      })
    : [];
  const names = new Map(rows.map(row => [row.id, row.username]));
  return tickets.map(t =>
    t.targetType === 'user' ? { ...t, targetUsername: names.get(t.targetId) ?? null } : t,
  );
}

export async function fileTicket(staff, { targetType, targetId, targetUsername, category, note }) {
  const notes = [];
  const isPlayer = targetType === 'user';
  const readTarget = isPlayer ? null : targetQuery(targetType, targetId);
  if (!isPlayer && !readTarget) {
    return noTarget;
  }
  const transaction = prisma.$transaction(async tx => {
    const player = isPlayer ? await findPlayer(tx, { targetId, targetUsername }) : null;
    if (player?.error) {
      return player;
    }
    const accounts = await lockTicketAccounts(tx, isPlayer ? [staff.id, player.id] : [staff.id]);
    const target = player ?? (await readTarget(tx))[0];
    if (!target) {
      return noTarget;
    }
    const resolvedId = String(target.id);
    const refused = isPlayer ? playerRefusal(staff, accounts.byId(resolvedId)) : null;
    if (refused) {
      return refused;
    }
    const filerRow = await tx.user.findUnique({
      where: { id: staff.id },
      select: { username: true },
    });
    const created = await tx.staffTicket.create({
      data: { filedById: staff.id, targetType, targetId: resolvedId, category, note },
    });
    const adminRows = accounts.resolvers;
    const details = {
      ticketId: created.id,
      category,
      filedBy: filerRow?.username ?? 'A moderator',
    };
    const emailKeys = await enqueueTicketEmailsTx(
      tx,
      adminRows.filter(admin => admin.emailVerified === true && admin.email),
      details,
    );
    for (const admin of adminRows) {
      const payload = { ticketId: created.id, category };
      await createNotificationTx(tx, admin.id, 'staffTicket', payload);
      notes.push({ userId: admin.id, type: 'staffTicket', payload });
    }
    await recordStaffActionTx(tx, {
      actorId: staff.id,
      actorRole: staff.role,
      capability: 'ticket.file',
      targetType: 'ticket',
      targetId: String(created.id),
      reason: category,
    });
    return { ticket: created, emailKeys };
  });
  const outcome = await withRetryableTxMapping(transaction);
  if (outcome.error) {
    return outcome;
  }
  const { ticket, emailKeys } = outcome;

  finalizeAll(notes);
  // Not awaited; whatever the kick cannot deliver waits in the outbox.
  kickTicketEmails(emailKeys);
  return { ticket };
}

/**
 * One page of tickets, newest first on (createdAt, id) (STAFF-CR-03). The
 * moderator's own-tickets rule and the status filter apply to every page;
 * `cursor` (already decoded) only says where the previous page stopped.
 */
export async function listTickets(staff, status, cursor = null) {
  const filters = [seesAll(staff) ? {} : ownedBy(staff)];
  if (status) {
    filters.push({ status });
  }
  if (cursor) {
    filters.push(olderThan(cursor));
  }
  const rows = await prisma.staffTicket.findMany({
    where: { AND: filters },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: listLimit + 1,
    include: { filedBy: { select: { id: true, username: true } } },
  });
  const { page, next } = pageOf(rows, listLimit);
  return { tickets: await withTargetUsernames(page), nextCursor: next };
}

/**
 * A ticket with one page of its replies (STAFF-CR-09): the newest
 * replyPageSize before `before` (already decoded; null for the latest),
 * returned oldest first for reading, with the cursor for the page before it.
 */
export async function getTicket(staff, id, before = null) {
  const ticket = await prisma.staffTicket.findFirst({
    where: visibleWhere(staff, id),
    include: { filedBy: { select: { id: true, username: true } } },
  });
  if (!ticket) {
    return notFound();
  }
  const rows = await prisma.staffTicketReply.findMany({
    where: before ? { AND: [{ ticketId: id }, olderThan(before)] } : { ticketId: id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: replyPageSize + 1,
    include: { author: { select: { id: true, username: true } } },
  });
  const { page, next } = pageOf(rows, replyPageSize);
  const [withName] = await withTargetUsernames([ticket]);
  return { ticket: { ...withName, replies: page.reverse() }, olderRepliesCursor: next };
}

export async function addReply(staff, id, body) {
  const notes = [];
  const transaction = prisma.$transaction(async tx => {
    const ticket = await tx.staffTicket.findFirst({ where: visibleWhere(staff, id) });
    if (!ticket) {
      return notFound();
    }
    // The filer's own reply tells the admins (lockTicketAccounts). Anyone
    // else's reply tells the filer, only while the filer is still a moderator
    // (STAFF-CR-11). An erased filer (filedById null) has no one to tell.
    // Either way every account is locked before the first write.
    const filersOwnReply = ticket.filedById !== null && staff.id === ticket.filedById;
    let recipients = [];
    if (filersOwnReply) {
      recipients = (await lockTicketAccounts(tx, [staff.id])).resolvers.map(row => row.id);
    } else if (await filerStillStaff(tx, ticket.filedById, staff.id)) {
      recipients = [ticket.filedById];
    }
    const reply = await tx.staffTicketReply.create({
      data: { ticketId: id, authorId: staff.id, body },
    });
    // The reply text stays in the ticket thread; the log only notes that it happened.
    await recordStaffActionTx(tx, {
      actorId: staff.id,
      actorRole: staff.role,
      capability: 'ticket.reply',
      targetType: 'ticket',
      targetId: String(id),
      reason: null,
      before: null,
      after: null,
    });
    for (const userId of recipients) {
      const payload = { ticketId: id };
      await createNotificationTx(tx, userId, 'staffTicketUpdate', payload);
      notes.push({ userId, type: 'staffTicketUpdate', payload });
    }
    return { reply };
  });
  const result = await withRetryableTxMapping(transaction);
  finalizeAll(notes);
  return result;
}

export async function setStatus(staff, id, status) {
  const notes = [];
  const transaction = prisma.$transaction(async tx => {
    const ticket = await tx.staffTicket.findUnique({ where: { id } });
    if (!ticket) {
      return notFound();
    }
    // Owner ruling (b), 2026-10-13: any status may become any other; only
    // the status it already has is refused, so nothing is logged or belled.
    if (ticket.status === status) {
      return { error: 'sameStatus' };
    }
    // Conditional on the status just read: of two racing changes, one wins.
    const changed = await tx.staffTicket.updateMany({
      where: { id, status: ticket.status },
      data: { status },
    });
    if (changed.count !== 1) {
      return { error: 'conflict' };
    }
    await recordStaffActionTx(tx, {
      actorId: staff.id,
      actorRole: staff.role,
      capability: 'ticket.resolve',
      targetType: 'ticket',
      targetId: String(id),
      before: { status: ticket.status },
      after: { status },
    });
    // Read after the ticket write, so a demotion that landed meanwhile is seen.
    if (await filerStillStaff(tx, ticket.filedById)) {
      const payload = { ticketId: id, status };
      await createNotificationTx(tx, ticket.filedById, 'staffTicketUpdate', payload);
      notes.push({ userId: ticket.filedById, type: 'staffTicketUpdate', payload });
    }
    return { ticket: await tx.staffTicket.findUnique({ where: { id } }) };
  });
  const result = await withRetryableTxMapping(transaction);
  finalizeAll(notes);
  return result;
}
