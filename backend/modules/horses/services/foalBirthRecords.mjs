/**
 * What a birth writes about itself, inside the foaling transaction
 * (split from foalingService.mjs to keep it under the 600-line cap).
 *
 * - foalBornPayload: the foalBorn notification's payload (canonical birth copy
 *   + direct `/horses/:foalId` link, Equoria-77wve).
 * - linkBreedingRecordToFoalTx: the breeding record names its foal (Equoria-wnlf0).
 * - foalBirthCare: the health and hunger a foal takes from its mare (Equoria-oyled).
 *
 * @module modules/horses/services/foalBirthRecords
 */

import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { toHealthWord } from '../../../utils/horseHealth.mjs';

const utcCalendarDateFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

/** Normalize foal sex to canonical lowercase 'colt', 'filly', or 'foal'. */
function foalSexLabel(sex) {
  const normalized = String(sex ?? '')
    .trim()
    .toLowerCase();
  if (normalized === 'colt' || normalized === 'stallion' || normalized === 'male') {
    return 'colt';
  }
  if (normalized === 'filly' || normalized === 'mare' || normalized === 'female') {
    return 'filly';
  }
  return 'foal';
}

/**
 * The foalBorn notification payload (Equoria-77wve / BF-06 2026-12-04).
 *
 * Canonical player-facing copy:
 *   "[Mare Name] foaled a (colt/filly) ([Horse Number]) on [Date]"
 * Direct link: `/horses/${foal.id}`.
 */
export function foalBornPayload(foal, dam, sire, now = new Date()) {
  const foalSex = foalSexLabel(foal?.sex);
  const parsedBirthDate =
    foal?.dateOfBirth instanceof Date
      ? foal.dateOfBirth
      : foal?.dateOfBirth
        ? new Date(foal.dateOfBirth)
        : null;
  const validBirthDate =
    parsedBirthDate && !Number.isNaN(parsedBirthDate.getTime())
      ? parsedBirthDate
      : gameCalendarDate(now);
  const bornDate = validBirthDate.toISOString().slice(0, 10);
  const formattedDate = utcCalendarDateFormat.format(validBirthDate);
  const link = `/horses/${foal.id}`;
  const message = `${dam.name} foaled a ${foalSex} (${foal.id}) on ${formattedDate}`;

  return {
    foalName: foal.name,
    foalId: foal.id,
    foalSex,
    damName: dam.name,
    sireName: sire.name,
    bornDate,
    link,
    message,
  };
}

/**
 * The care fields a foal is born with: its mare's (owner ruling 2026-10-23, Equoria-w4ivy;
 * Equoria-oyled). It takes the mare's own fields, not her graded health, so the vet and feed
 * days keep counting and feeding the foal undoes a hunger drop, as for her.
 *
 * Her stored vet finding becomes its health word: 'Injured' is a Bad foal, never an injured
 * one. A mare never vetted has a foal never vetted (null). A caller's explicit `healthStatus`
 * wins; a missing vet date, which would read Bad over it, is then left to the column default.
 */
export function foalBirthCare(dam, healthStatus) {
  return {
    healthStatus: healthStatus || toHealthWord(dam.healthStatus ?? 'Excellent'),
    lastVettedDate: dam.lastVettedDate ?? (healthStatus ? undefined : null),
    lastFedDate: dam.lastFedDate,
    hungerSince: dam.hungerSince,
  };
}

/**
 * Equoria-wnlf0 (audit BRE-11): name the foal on the breeding that made it — the
 * dam's latest COMPLETED record for this sire with no foal yet (written at
 * conception by an own pair, a public booking or an approved private request).
 * A pregnancy older than breeding records has none; then nothing is linked.
 * Runs inside the foaling transaction, after the dam's row is claimed.
 */
export async function linkBreedingRecordToFoalTx(tx, { damId, sireId, foalId }) {
  const record = await tx.breedingRecord.findFirst({
    where: { damId, sireId, status: 'COMPLETED', foalId: null },
    orderBy: { id: 'desc' },
    select: { id: true },
  });
  if (record) {
    await tx.breedingRecord.update({ where: { id: record.id }, data: { foalId } });
  }
}
