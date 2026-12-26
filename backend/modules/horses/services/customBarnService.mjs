import prisma from '../../../../packages/database/prismaClient.mjs';
import { maxPostgresInt } from '../../../constants/postgresInt.mjs';
import { retirementAgeYears } from '../../../constants/horseAgePolicy.mjs';
import AppError from '../../../errors/AppError.mjs';
import { liveHorseAgeYears } from '../../../utils/horseAge.mjs';
import { recordStaffActionTx } from '../../staff/index.mjs';

export const customBarnNameMaxLength = 40;

class CustomBarnError extends AppError {
  constructor(message, statusCode, code) {
    super(message, statusCode);
    this.code = code;
  }
}

const barnNotFound = () =>
  new CustomBarnError('That barn is not available.', 404, 'customBarnNotFound');
const horseNotFound = () =>
  new CustomBarnError('That horse is not available.', 404, 'horseNotFound');

function cleanBarnName(name) {
  if (typeof name !== 'string') {
    throw new CustomBarnError('Enter a barn name.', 400, 'invalidCustomBarnName');
  }
  const cleaned = name.trim();
  const length = Array.from(cleaned).length;
  if (length < 1 || length > customBarnNameMaxLength) {
    throw new CustomBarnError(
      `Barn names must be between 1 and ${customBarnNameMaxLength} characters.`,
      400,
      'invalidCustomBarnName',
    );
  }
  return cleaned;
}

function requirePositiveWholeNumber(value) {
  if (!Number.isSafeInteger(value) || value < 1 || value > maxPostgresInt) {
    throw new CustomBarnError('Slots must be a positive whole number.', 400, 'invalidSlotGrant');
  }
}

/**
 * Two barn changes of one player take turns on their User row, before any horse. FOR NO KEY
 * UPDATE, not FOR UPDATE: assigning a rider, groom or trainer holds the horse and then only
 * refers to the player, and must not have to wait for a barn change that wants that horse
 * (Equoria-83sgo).
 */
async function lockUser(tx, userId) {
  const rows = await tx.$queryRaw`
    SELECT "id", "customBarnSlots" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  if (rows.length !== 1) {
    throw new CustomBarnError('That player is not available.', 404, 'userNotFound');
  }
  return rows[0];
}

async function ownedBarn(tx, userId, barnId) {
  const barn = await tx.customBarn.findFirst({ where: { id: barnId, userId } });
  if (!barn) {
    throw barnNotFound();
  }
  return barn;
}

function automaticCategory(horse) {
  const ageYears = liveHorseAgeYears(horse);
  if (ageYears >= retirementAgeYears) {
    return 'retired';
  }
  if (horse.sex === 'Colt' || horse.sex === 'Stallion') {
    return ageYears < 3 ? 'colts' : 'stallions';
  }
  if (horse.sex === 'Filly' || horse.sex === 'Mare') {
    return ageYears < 3 ? 'fillies' : 'mares';
  }
  return 'unknown';
}

export async function grantCustomBarnSlots({ actor, targetUserId, amount, reason }) {
  requirePositiveWholeNumber(amount);
  if (!actor?.id || !actor?.role) {
    throw new CustomBarnError('A staff actor is required.', 403, 'staffRequired');
  }
  return prisma.$transaction(async tx => {
    const target = await lockUser(tx, targetUserId);
    const current = Number(target.customBarnSlots);
    if (current > maxPostgresInt - amount) {
      throw new CustomBarnError(
        'That grant would exceed the slot limit.',
        400,
        'slotGrantOverflow',
      );
    }
    const updated = await tx.user.update({
      where: { id: targetUserId },
      data: { customBarnSlots: { increment: amount } },
      select: { id: true, customBarnSlots: true },
    });
    await recordStaffActionTx(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      capability: 'customBarnSlots.grant',
      targetType: 'user',
      targetId: targetUserId,
      reason,
      before: { customBarnSlots: current },
      after: { customBarnSlots: updated.customBarnSlots },
    });
    return updated;
  });
}

export async function createCustomBarn({ userId, name }) {
  const cleanedName = cleanBarnName(name);
  return prisma.$transaction(async tx => {
    const user = await lockUser(tx, userId);
    const usedSlots = await tx.customBarn.count({ where: { userId } });
    if (usedSlots >= Number(user.customBarnSlots)) {
      throw new CustomBarnError(
        user.customBarnSlots === 0
          ? 'A custom barn slot is required to create a barn.'
          : 'All of your custom barn slots are in use.',
        403,
        'customBarnSlotRequired',
      );
    }
    return tx.customBarn.create({ data: { userId, name: cleanedName } });
  });
}

export async function renameCustomBarn({ userId, barnId, name }) {
  const cleanedName = cleanBarnName(name);
  return prisma.$transaction(async tx => {
    await lockUser(tx, userId);
    await ownedBarn(tx, userId, barnId);
    return tx.customBarn.update({ where: { id: barnId }, data: { name: cleanedName } });
  });
}

export async function deleteCustomBarn({ userId, barnId }) {
  return prisma.$transaction(async tx => {
    await lockUser(tx, userId);
    await ownedBarn(tx, userId, barnId);
    // Lowest id first, as letting a rider go takes the rider's horses: the update alone takes
    // them in no set order.
    await tx.$queryRaw`
      SELECT "id" FROM "horses" WHERE "userId" = ${userId} AND "customBarnId" = ${barnId}
      ORDER BY "id" FOR NO KEY UPDATE`;
    await tx.horse.updateMany({
      where: { userId, customBarnId: barnId },
      data: { customBarnId: null },
    });
    await tx.customBarn.delete({ where: { id: barnId } });
    return { deleted: true };
  });
}

export async function assignHorseToCustomBarn({ userId, barnId, horseId }) {
  return prisma.$transaction(async tx => {
    await lockUser(tx, userId);
    await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR UPDATE`;
    const horse = await tx.horse.findUnique({
      where: { id: horseId },
      select: { id: true, userId: true },
    });
    if (!horse || horse.userId !== userId) {
      throw horseNotFound();
    }
    await ownedBarn(tx, userId, barnId);
    return tx.horse.update({
      where: { id: horseId },
      data: { customBarnId: barnId },
      select: { id: true, customBarnId: true },
    });
  });
}

export async function unassignHorseFromCustomBarn({ userId, horseId }) {
  return prisma.$transaction(async tx => {
    await lockUser(tx, userId);
    await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR UPDATE`;
    const horse = await tx.horse.findUnique({
      where: { id: horseId },
      select: { id: true, userId: true },
    });
    if (!horse || horse.userId !== userId) {
      throw horseNotFound();
    }
    return tx.horse.update({
      where: { id: horseId },
      data: { customBarnId: null },
      select: { id: true, customBarnId: true },
    });
  });
}

export async function setActiveCustomBarn({ userId, barnId }) {
  return prisma.$transaction(async tx => {
    await lockUser(tx, userId);
    if (barnId !== null) {
      await ownedBarn(tx, userId, barnId);
    }
    await tx.customBarn.updateMany({
      where: { userId, isActive: true },
      data: { isActive: false },
    });
    if (barnId === null) {
      return null;
    }
    return tx.customBarn.update({ where: { id: barnId }, data: { isActive: true } });
  });
}

/**
 * The barn show entry offers horses from (BF-03): while a barn is Active, only the horses that
 * stand in it; without one, every horse. One rule for every screen that offers or counts them.
 *
 * @param {object} db
 * @param {string} userId
 * @returns {Promise<{ activeBarn: string|null, offers: (horse: { customBarnId: number|null }) => boolean }>}
 */
export async function readEntryBarn(db, userId) {
  const barn = await db.customBarn.findFirst({
    where: { userId, isActive: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true },
  });
  return {
    activeBarn: barn?.name ?? null,
    offers: ({ customBarnId }) => barn === null || customBarnId === barn.id,
  };
}

export async function listCustomBarnRoster(userId) {
  const [user, barns, horses] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { customBarnSlots: true } }),
    prisma.customBarn.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.horse.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, name: true, sex: true, age: true, dateOfBirth: true, customBarnId: true },
    }),
  ]);
  if (!user) {
    throw new CustomBarnError('That player is not available.', 404, 'userNotFound');
  }
  const rosterHorses = horses.map(horse => ({
    ...horse,
    automaticCategory: automaticCategory(horse),
  }));
  return {
    slots: user.customBarnSlots,
    horses: rosterHorses,
    barns: barns.map(barn => ({
      ...barn,
      horses: rosterHorses.filter(horse => horse.customBarnId === barn.id),
    })),
  };
}
