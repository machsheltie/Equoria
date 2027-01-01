/**
 * Horse Stud Controller
 *
 * Equoria-xod8b (child A of Equoria-mh937): extracted from horseController.mjs.
 * Owns stud-listing endpoints (Equoria-q072).
 *
 * Equoria-q4uem.9 (owner rulings, Stacey 2026-10-02 / 2026-10-15): the PLAYER
 * decides whether her stallion stands at stud and for what fee, and a sale
 * clears the listing. `requireOwnership` only READS the horse; an old owner's
 * request that passed it before a sale used to land a plain
 * `update({ where: { id } })` on the buyer's horse afterwards (re-list,
 * re-price or unlist). Every listing write is now a guarded claim that pins the
 * CURRENT owner — `updateMany` with `userId: req.user.id` in the WHERE, inside
 * a retryable transaction — and a claim that matches no row answers the same
 * 404 the ownership middleware gives a horse the caller does not own.
 *
 * Equoria-uk236: both first lock the players whose requests they may decline, then the horse, as
 * every other path does. Each updates the horse once, so PostgreSQL does not check its foreign
 * keys (owner, breeder) again; a second update would need those accounts in the first pass too.
 */
import logger from '../../../utils/logger.mjs';
import { RetryableTransactionError } from '../../../utils/retryableTransaction.mjs';
import { AppError } from '../../../errors/index.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { finalizeNotificationAfterCommit } from '../../../utils/notificationService.mjs';
import { recordOwnerStudChangeTx } from '../../staff/index.mjs';
import {
  declinePendingRequestsForSire,
  lockAccountsForHorseSaleTx,
  runWithAccountsFirst,
} from '../services/studRequestCleanup.mjs';
import {
  isMaleHorse,
  minBreedingAgeYears,
  maxBreedingAgeYears,
} from '../services/breedingPairRules.mjs';
import { getHorseAgeYears, liveHorseSex } from '../../../utils/horseAge.mjs';
import { horseSexFilterValues } from '../../../../packages/database/horseSexCanonical.mjs';

/** Owner ruling 2026-10-15: the stallion owner chooses Public Stud or Private Stud. */
const studStatusByMode = Object.freeze({
  public: studStatuses.public,
  private: studStatuses.private,
});

const studListingSelect = {
  id: true,
  name: true,
  sex: true,
  age: true,
  dateOfBirth: true,
  studStatus: true,
  studFee: true,
};

/** The written listing, with the sex the horse has today (Equoria-wa1ze). An old empty fee is 0. */
const listingOf = ({ age, dateOfBirth, ...listing }) => ({
  ...listing,
  studFee: listing.studFee ?? 0,
  sex: liveHorseSex({ sex: listing.sex, age, dateOfBirth }),
});

/**
 * The body refusing a stallion outside the 3-20 breeding window, or null.
 * Owner rulings (Stacey, 2026-10-23, Equoria-e7tgc.2 / Equoria-e7tgc.4 /
 * Equoria-0norx.2): stallions stand at stud only within it. Retired stallions
 * (21+) cannot be listed or have their listing edited, though owners can still
 * unlist them via DELETE.
 */
function studAgeRefusal({ name, dateOfBirth }) {
  const ageYears = getHorseAgeYears(dateOfBirth);
  if (ageYears < minBreedingAgeYears) {
    return {
      success: false,
      code: 'stallionTooYoungForStud',
      message: `${name} cannot stand at stud until he is ${minBreedingAgeYears} years old.`,
    };
  }
  if (ageYears > maxBreedingAgeYears) {
    return {
      success: false,
      code: 'stallionRetiredFromStud',
      message: `${name} is retired and cannot stand at stud (${ageYears} game-years; horses breed until ${maxBreedingAgeYears}).`,
    };
  }
  return null;
}
const busyMessage = 'The stud barn is busy right now, please retry in a moment.';

/** The page did not know that he had left stud, or been put at stud (Equoria-aqxv4.6). */
class OtherStandingError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** The error `requireOwnership('horse')` throws for a horse the caller cannot see (CWE-639). */
function horseNotFound() {
  return new AppError('Horse not found', 404);
}

/**
 * Map an error thrown out of a listing transaction. A retryable 503 keeps its
 * `{ success, message }` body; any other AppError (the guarded-claim 404) gets
 * exactly the body the ownership middleware sends (ownership.mjs, its
 * `AppError.isAppError` branch), so a horse sold mid-request is
 * indistinguishable from a horse the caller never owned. Returns null for an
 * unexpected error, which the caller logs as a 500.
 */
function sendMappedError(res, error) {
  if (error instanceof RetryableTransactionError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  if (AppError.isAppError(error)) {
    return res.status(error.statusCode).json({
      success: false,
      message: error.message,
      status: error.status,
    });
  }
  return null;
}

/**
 * List a stallion at stud (Equoria-q072), or change its fee or mode.
 * POST /api/v1/horses/:id/stud-listing
 * Body: { studFee: number (non-negative integer), mode?: 'public' | 'private' }
 * (mode omitted: the current mode is kept; a first listing is Public)
 * ?feeOnly=true (Equoria-aqxv4.6): changes the fee of a stallion who is at stud and nothing
 * else; one who is not is refused with 409 `notAtStud`, never listed.
 * ?modeChange=true: the same for the mode. The fee he has stays unless studFee is sent too, so a
 * page never writes back a fee that was changed since it was read.
 * ?newListing=true: from a page that shows him as not at stud. One who is at stud by now is
 * left as he is with 409 `alreadyAtStud`, so his mode and his requests are never lost unseen.
 *
 * Owner ruling S-Q2 (2026-10-16): leaving Private Stud (here: switching to
 * Public) declines its pending requests in the same transaction; a fee change
 * that stays Private leaves them (S6 pins the requested fee).
 */
export async function listHorseAtStud(req, res) {
  try {
    if (!req.horse) {
      logger.error(
        '[horseController.listHorseAtStud] req.horse not set — requireOwnership middleware did not run',
      );
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }

    if (!isMaleHorse(req.horse)) {
      return res.status(400).json({
        success: false,
        message: 'Only stallions can be listed at stud',
      });
    }

    const ageRefusal = studAgeRefusal(req.horse);
    if (ageRefusal) {
      return res.status(400).json(ageRefusal);
    }

    const isFeeOnly = req.query?.feeOnly === 'true';
    const isModeChange = req.query?.modeChange === 'true';
    const isNewListing = req.query?.newListing === 'true';

    // Undefined leaves the fee he has.
    const studFee =
      isModeChange && req.body?.studFee === undefined ? undefined : Number(req.body?.studFee);
    if (studFee !== undefined && (!Number.isInteger(studFee) || studFee < 0)) {
      return res.status(400).json({
        success: false,
        message: 'studFee must be a non-negative integer',
      });
    }

    // An omitted mode KEEPS the stallion's current mode (a fee edit must not
    // flip a Private stallion to Public and decline its requests); only a
    // horse with no listing yet defaults to Public. Resolved in the tx below.
    const mode = req.body?.mode;
    const requestedStatus = mode === undefined ? null : studStatusByMode[mode];
    if (mode !== undefined && !requestedStatus) {
      return res
        .status(400)
        .json({ success: false, message: "mode must be 'public' or 'private'" });
    }

    const horseId = req.horse.id;
    const ownerId = req.user.id;
    const { updated, notifications } = await runWithAccountsFirst(
      async tx => {
        const lockedOwnerIds = await lockAccountsForHorseSaleTx(tx, { horseId, userIds: [] });
        const current = await tx.horse.findUnique({
          where: { id: horseId },
          select: { studStatus: true },
        });
        const listedStatuses = Object.values(studStatusByMode);
        const statusToWrite =
          requestedStatus ??
          (!isNewListing && listedStatuses.includes(current?.studStatus)
            ? current.studStatus
            : studStatusByMode.public);
        // Guarded claim: the caller must STILL own this stallion at write time. On his
        // 3rd birthday he may still be stored as a Colt (Equoria-wa1ze).
        const claim = await tx.horse.updateMany({
          where: {
            id: horseId,
            userId: ownerId,
            sex: { in: horseSexFilterValues('Stallion') },
            ...((isFeeOnly || isModeChange) && { studStatus: { in: listedStatuses } }),
            // SQL's NOT IN never matches an empty column.
            ...(isNewListing && {
              OR: [{ studStatus: null }, { studStatus: { notIn: listedStatuses } }],
            }),
          },
          // Undefined leaves the mode he has.
          data: { studStatus: isFeeOnly ? undefined : statusToWrite, studFee },
        });
        if (claim.count !== 1) {
          const isStillTheirs =
            (isFeeOnly || isModeChange || isNewListing) &&
            (await tx.horse.count({ where: { id: horseId, userId: ownerId } })) === 1;
          if (!isStillTheirs) {
            throw horseNotFound();
          }
          const { name } = req.horse;
          throw isNewListing
            ? new OtherStandingError('alreadyAtStud', `${name} is already at stud.`)
            : new OtherStandingError('notAtStud', `${name} is not at stud.`);
        }
        await recordOwnerStudChangeTx(tx, horseId);
        // The claim holds the row now: ask his age again, as staff may have changed it
        // since the check above (Equoria-wa1ze). Throwing rolls the listing back.
        const listed = await tx.horse.findUnique({
          where: { id: horseId },
          select: studListingSelect,
        });
        const heldAgeRefusal = studAgeRefusal(listed);
        if (heldAgeRefusal) {
          throw Object.assign(new Error(heldAgeRefusal.code), { studRefusal: heldAgeRefusal });
        }
        const declined =
          listed.studStatus === studStatusByMode.private
            ? []
            : await declinePendingRequestsForSire(tx, {
                sireId: horseId,
                reason: 'listingChanged',
                lockedOwnerIds,
              });
        return { updated: listed, notifications: declined };
      },
      { message: busyMessage, txOptions: { timeout: 30000 } },
    );
    for (const note of notifications) {
      finalizeNotificationAfterCommit(note.userId, note.type, note.payload);
    }

    const data = listingOf(updated);
    logger.info(
      `[horseController.listHorseAtStud] horse ${updated.id} listed at stud for fee ${data.studFee}`,
    );

    return res.status(200).json({
      success: true,
      message: `Horse ${updated.name} listed at stud`,
      data,
    });
  } catch (error) {
    if (error.studRefusal) {
      return res.status(400).json(error.studRefusal);
    }
    if (error instanceof OtherStandingError) {
      return res.status(409).json({ success: false, code: error.code, message: error.message });
    }
    const mapped = sendMappedError(res, error);
    if (mapped) {
      return mapped;
    }
    logger.error(
      `[horseController.listHorseAtStud] Error: ${error.message}\nStack: ${error.stack}`,
    );
    return res.status(500).json({ success: false, message: 'Failed to list horse at stud' });
  }
}

/**
 * Unlist a stallion from stud (Equoria-q072).
 * DELETE /api/v1/horses/:id/stud-listing
 */
export async function unlistHorseAtStud(req, res) {
  try {
    if (!req.horse) {
      logger.error(
        '[horseController.unlistHorseAtStud] req.horse not set — requireOwnership middleware did not run',
      );
      return res.status(500).json({ success: false, message: 'Internal server error' });
    }

    const horseId = req.horse.id;
    const ownerId = req.user.id;
    const { updated, notifications } = await runWithAccountsFirst(
      async tx => {
        const lockedOwnerIds = await lockAccountsForHorseSaleTx(tx, { horseId, userIds: [] });
        // Guarded claim: the caller must STILL own this horse at write time.
        const claim = await tx.horse.updateMany({
          where: { id: horseId, userId: ownerId },
          data: { studStatus: studStatuses.none, studFee: 0 },
        });
        if (claim.count !== 1) {
          throw horseNotFound();
        }
        await recordOwnerStudChangeTx(tx, horseId);
        // Owner ruling S-Q2 (2026-10-16): unlisting declines pending requests.
        const declined = await declinePendingRequestsForSire(tx, {
          sireId: horseId,
          reason: 'listingChanged',
          lockedOwnerIds,
        });
        return {
          updated: await tx.horse.findUnique({
            where: { id: horseId },
            select: studListingSelect,
          }),
          notifications: declined,
        };
      },
      { message: busyMessage, txOptions: { timeout: 30000 } },
    );
    for (const note of notifications) {
      finalizeNotificationAfterCommit(note.userId, note.type, note.payload);
    }

    logger.info(`[horseController.unlistHorseAtStud] horse ${updated.id} unlisted from stud`);

    return res.status(200).json({
      success: true,
      message: `Horse ${updated.name} unlisted from stud`,
      data: listingOf(updated),
    });
  } catch (error) {
    const mapped = sendMappedError(res, error);
    if (mapped) {
      return mapped;
    }
    logger.error(
      `[horseController.unlistHorseAtStud] Error: ${error.message}\nStack: ${error.stack}`,
    );
    return res.status(500).json({ success: false, message: 'Failed to unlist horse from stud' });
  }
}
