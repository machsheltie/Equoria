import { horseNameRejectionReason } from './horseNamePolicy.mjs';

function validateClaimData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new TypeError('Ownership claim data must be an object.');
  }
  if (Object.hasOwn(data, 'userId') || Object.hasOwn(data, 'customBarnId')) {
    throw new TypeError('Ownership fields are controlled by horseOwnershipService.');
  }
  if (Object.hasOwn(data, 'name') && horseNameRejectionReason(data.name)) {
    throw new TypeError('Ownership claim data contains an invalid horse name.');
  }
}

export async function claimHorseOwnershipTx(
  tx,
  { horseId, fromUserId, toUserId, guard = {}, data = {} },
) {
  validateClaimData(data);
  const result = await tx.horse.updateMany({
    where: { id: horseId, userId: fromUserId, ...guard },
    data: { ...data, userId: toUserId, customBarnId: null },
  });
  return result.count;
}

export async function pinHorseOwnerTx(tx, { horseId, ownerId, guard = {} }) {
  const result = await tx.horse.updateMany({
    where: { id: horseId, userId: ownerId, ...guard },
    data: { userId: ownerId },
  });
  return result.count;
}
