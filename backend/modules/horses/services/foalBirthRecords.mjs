/**
 * What a birth writes about itself, inside the foaling transaction
 * (split from foalingService.mjs to keep it under the 600-line cap).
 *
 * - foalBornPayload: the foalBorn notification's payload (the notice links the
 *   foal's name to its horse page, Equoria-nzl9e).
 * - linkBreedingRecordToFoalTx: the breeding record names its foal (Equoria-wnlf0).
 *
 * @module modules/horses/services/foalBirthRecords
 */

const utcCalendarDateFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

/** Normalize foal sex to canonical lowercase 'colt' or 'filly'. */
function foalSexLabel(sex) {
  const normalized = String(sex ?? '').toLowerCase();
  if (normalized === 'colt' || normalized === 'stallion' || normalized === 'male') {
    return 'colt';
  }
  return 'filly';
}

/**
 * The foalBorn notification payload (Equoria-77wve / BF-06 2026-12-04).
 *
 * Canonical player-facing copy:
 *   "[Mare Name] foaled a (colt/filly) ([Horse Number]) on [Date]"
 * Direct link: `/horses/${foal.id}`.
 */
export function foalBornPayload(foal, dam, sire) {
  const foalSex = foalSexLabel(foal?.sex);
  const birthDate =
    foal?.dateOfBirth instanceof Date
      ? foal.dateOfBirth
      : foal?.dateOfBirth
        ? new Date(foal.dateOfBirth)
        : new Date();
  const validBirthDate = Number.isNaN(birthDate.getTime()) ? new Date() : birthDate;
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
