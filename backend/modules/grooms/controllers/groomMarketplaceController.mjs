/**
 * Groom Marketplace Controller
 * Handles API endpoints for the groom marketplace system
 *
 * Features:
 * - Get available grooms in marketplace
 * - Refresh marketplace (free or premium)
 * - Hire grooms from marketplace
 * - State is persisted in the database (staff_marketplace_state table)
 */

import {
  generateMarketplace,
  needsRefresh,
  getRefreshCost,
  marketplaceConfig,
} from '../services/groomMarketplace.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import {
  recordTransactionTx,
  debitMoneyOrThrow,
  InsufficientFundsError,
  systemAccountBurn,
} from '../../economy/index.mjs';
import { maxGroomsPerUser } from '../../../config/groomConfig.mjs';
import { CapExceededError } from '../groomErrors.mjs';
// Equoria-bvddn.19: remove the hired offer INSIDE the hire transaction via a
// compare-and-swap on the persisted offer list, instead of a post-commit
// read-filter-write against a pre-transaction snapshot.
import { removeMarketplaceOfferCas } from '../../../utils/staffMarketplaceOfferCas.mjs';
import { StaleOfferError } from '../../../errors/index.mjs';
import { staffHireRefusal } from '../../../errors/staffHireRefusalCodes.mjs';
import { isStaffLevel, staffLevelFee } from '../../../constants/staffLevels.mjs';
import { publicStaffRow } from '../../../utils/staffPublicView.mjs';
// Equoria-m9lz1: draw the groom's HIDDEN retirement age at hire, inside the
// hire transaction, so a hired groom always has a schedule and a rolled-back
// hire leaves no orphan schedule row.
import { ensureRetirementSchedule } from '../services/groomRetirementScheduleService.mjs';
// Equoria-ypb7d.1: every groom enters the game with an age drawn from 18-24.
import { drawStartAge } from '../services/groomAgeService.mjs';
// Equoria-ypb7d.2: hiring OPENS AN ENGAGEMENT. Players never own grooms.
import { openEngagementTx } from '../services/groomEngagementService.mjs';
import { ensureGrowthProfileTx } from '../../../services/staffGrowthService.mjs';
// Equoria-95yrv: the weekly fee's rate and cap, published with the offer list.
import { maxHorsesPerGroom } from '../services/groomSalaryService.mjs';

const staffType = 'groom';

// Keep old workers able to hire newly refreshed offers until the G4 cutover.
// These storage values are filtered out by publicStaffRow.
function generateStoredMarketplace() {
  return generateMarketplace().map(offer => ({
    ...offer,
    specialty: 'general',
    skillLevel: 'novice',
  }));
}

// Preserve the old quote for pre-star offers until the cache is normalized.
// A valid stored star always takes priority.
function cachedGroomStarLevel(offer) {
  if (isStaffLevel(offer.starLevel)) {
    return offer.starLevel;
  }
  switch (offer.skillLevel) {
    case 'master':
      return 'expert';
    case 'expert':
      return 'advanced';
    case 'intermediate':
      return 'intermediate';
    case 'novice':
      return Number(offer.experience) >= 3 ? 'novice' : 'rookie';
    default:
      return 'rookie';
  }
}

function publicGroomOffer(offer) {
  const starLevel = cachedGroomStarLevel(offer);
  return publicStaffRow('groom', { ...offer, starLevel, weeklyFee: staffLevelFee(starLevel) });
}

/**
 * Load (or auto-generate) the persisted marketplace state for a user.
 * If no record exists or the refresh window has expired, a fresh set of
 * offers is generated and stored before returning.
 * @param {string} userId
 * @returns {Promise<{offers: Array, lastRefresh: Date, refreshCount: number}>}
 */
async function loadOrCreateMarketplace(userId) {
  const record = await prisma.staffMarketplaceState.findUnique({
    where: { userIdStaffType: { userId, staffType } },
  });

  if (!record || needsRefresh(record.lastRefresh)) {
    const grooms = generateStoredMarketplace();
    const refreshCount = (record?.refreshCount ?? 0) + 1;
    const updated = await prisma.staffMarketplaceState.upsert({
      where: { userIdStaffType: { userId, staffType } },
      create: { userId, staffType, offers: grooms, refreshCount },
      update: { offers: grooms, lastRefresh: new Date(), refreshCount },
    });
    logger.info(
      `[groomMarketplace] Generated new marketplace for user ${userId} with ${grooms.length} grooms`,
    );
    return {
      offers: updated.offers,
      lastRefresh: updated.lastRefresh,
      refreshCount: updated.refreshCount,
    };
  }

  return {
    offers: record.offers,
    lastRefresh: record.lastRefresh,
    refreshCount: record.refreshCount,
  };
}

/**
 * Get marketplace for a user
 */
export async function getMarketplace(req, res) {
  try {
    const userId = req.user.id;
    logger.info(`[groomMarketplace] Getting marketplace for user ${userId}`);

    const { offers, lastRefresh, refreshCount } = await loadOrCreateMarketplace(userId);

    const nextFreeRefresh = new Date(lastRefresh);
    nextFreeRefresh.setHours(nextFreeRefresh.getHours() + marketplaceConfig.refreshIntervalHours);
    const refreshCost = getRefreshCost(lastRefresh);

    res.status(200).json({
      success: true,
      message: 'Marketplace retrieved successfully',
      data: {
        // Owner rulings q226/q228: every offer shows its weekly fee, the price its hire charges.
        grooms: offers.map(publicGroomOffer),
        lastRefresh,
        nextFreeRefresh,
        refreshCost,
        canRefreshFree: refreshCost === 0,
        refreshCount,
        // Each offer carries its own weekly fee (its star level's price, owner
        // ruling 2026-10-28, q228); the horse cap travels with the list.
        maxHorsesPerGroom,
      },
    });
  } catch (error) {
    logger.error(`[groomMarketplace] Error getting marketplace: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to get marketplace', data: null });
  }
}

/**
 * Refresh marketplace for a user
 */
export async function refreshMarketplace(req, res) {
  try {
    const userId = req.user.id;
    const { force = false } = req.body;
    logger.info(`[groomMarketplace] Refreshing marketplace for user ${userId}, force: ${force}`);

    const record = await prisma.staffMarketplaceState.findUnique({
      where: { userIdStaffType: { userId, staffType } },
    });
    const refreshCost = getRefreshCost(record?.lastRefresh ?? null);

    // Pay-required early-out (unchanged behavior + response shape).
    if (refreshCost > 0 && !force) {
      const nextFreeRefresh = record
        ? new Date(
            record.lastRefresh.getTime() + marketplaceConfig.refreshIntervalHours * 60 * 60 * 1000,
          )
        : new Date();
      return res.status(400).json({
        success: false,
        message: `Marketplace refresh costs $${refreshCost}. Set force=true to pay for refresh.`,
        data: { cost: refreshCost, nextFreeRefresh },
      });
    }

    // Friendly pre-validation for the paid path (mirrors the trainer/rider
    // twins): a fast 404/400 before the tx. The AUTHORITATIVE guard is the
    // atomic debitMoneyOrThrow inside the tx below — this pre-check is cosmetic
    // and NOT relied on for concurrency safety.
    if (refreshCost > 0 && force) {
      const user = await prisma.user.findUnique({ where: { id: userId }, select: { money: true } });
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found', data: null });
      }
      if (user.money < refreshCost) {
        return res.status(400).json({
          success: false,
          message: `Insufficient funds. Refresh costs $${refreshCost}`,
          data: { required: refreshCost, available: user.money },
        });
      }
    }

    // Equoria-t7ywe: wrap the paid-refresh debit AND the staffMarketplaceState
    // .upsert in ONE $transaction so the two writes share rollback semantics.
    // Pre-fix the charge was a bare `prisma.user.update({ money: { decrement } })`
    // against the autocommit singleton — NOT atomic with the upsert and with no
    // predicate: concurrent force-refreshes double-spent (TOCTOU -> negative
    // balance), and an upsert failure left the user charged for nothing. The
    // conditional debit now runs inside the tx via debitMoneyOrThrow (atomic
    // `updateMany where money >= cost` predicate + paired burn credit), a
    // principal debit ledger row is written via recordTransactionTx, and
    // InsufficientFundsError surfaces as a 400. Mirrors refreshTrainerMarketplace
    // / refreshRiderMarketplace (Equoria-t65fh / kl16c).
    const grooms = generateStoredMarketplace();
    const refreshCount = (record?.refreshCount ?? 0) + 1;
    let updated;
    try {
      updated = await withRetryableTxMapping(
        prisma.$transaction(async tx => {
          if (refreshCost > 0 && force) {
            // Equoria-kl16c: paired SystemAccount burn credit (money conservation).
            await debitMoneyOrThrow(tx, {
              userId,
              amount: refreshCost,
              systemAccount: systemAccountBurn,
              category: 'groomMarketplaceRefreshBurn',
              description: 'Groom marketplace refresh fee',
              metadata: { staffType },
            });
            // Principal user-facing debit ledger row (t7ywe: ledger row present).
            await recordTransactionTx(tx, {
              userId,
              type: 'debit',
              amount: refreshCost,
              category: 'groomMarketplaceRefresh',
              description: 'Groom marketplace refresh fee',
              metadata: { staffType },
            });
          }
          return tx.staffMarketplaceState.upsert({
            where: { userIdStaffType: { userId, staffType } },
            create: { userId, staffType, offers: grooms, refreshCount },
            update: { offers: grooms, lastRefresh: new Date(), refreshCount },
          });
        }),
        { message: 'The marketplace is busy right now, please retry in a moment.' },
      );
    } catch (txErr) {
      if (txErr instanceof InsufficientFundsError) {
        return res.status(400).json({
          success: false,
          message: `Insufficient funds. Refresh costs $${refreshCost}`,
          data: { required: refreshCost },
        });
      }
      throw txErr;
    }

    const nextFreeRefresh = new Date(updated.lastRefresh);
    nextFreeRefresh.setHours(nextFreeRefresh.getHours() + marketplaceConfig.refreshIntervalHours);

    logger.info(
      `[groomMarketplace] Refreshed marketplace for user ${userId} with ${grooms.length} new grooms`,
    );

    res.status(200).json({
      success: true,
      message: 'Marketplace refreshed successfully',
      data: {
        grooms: updated.offers.map(publicGroomOffer),
        lastRefresh: updated.lastRefresh,
        nextFreeRefresh,
        refreshCost: 0,
        canRefreshFree: true,
        refreshCount: updated.refreshCount,
        paidRefresh: refreshCost > 0,
      },
    });
  } catch (error) {
    // Equoria-7x9po: surface the retryable 503 from withRetryableTxMapping.
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[groomMarketplace] Error refreshing marketplace: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to refresh marketplace', data: null });
  }
}

/**
 * Hire a groom from the marketplace
 */
export async function hireFromMarketplace(req, res) {
  try {
    const userId = req.user.id;
    const { marketplaceId } = req.body;

    if (!marketplaceId) {
      return res
        .status(400)
        .json({ success: false, message: 'marketplaceId is required', data: null });
    }

    logger.info(`[groomMarketplace] User ${userId} attempting to hire groom ${marketplaceId}`);

    const record = await prisma.staffMarketplaceState.findUnique({
      where: { userIdStaffType: { userId, staffType } },
    });
    if (!record) {
      return res.status(404).json({
        success: false,
        message: 'No marketplace found. Please refresh marketplace first.',
        data: null,
      });
    }

    const offers = Array.isArray(record.offers) ? record.offers : [];
    const groomIndex = offers.findIndex(g => g.marketplaceId === marketplaceId);
    if (groomIndex === -1) {
      return res
        .status(404)
        .json({ success: false, message: 'Groom not found in marketplace', data: null });
    }

    const groomData = offers[groomIndex];
    // Owner ruling 2026-10-28 (Equoria-nawn5): hiring charges one week at the groom's
    // star-level price quoted by the listing.
    const starLevel = cachedGroomStarLevel(groomData);
    const hiringCost = staffLevelFee(starLevel);

    // Equoria-hduc5: fast-path roster-cap reject (mirrors hireGroom). Previously
    // hireFromMarketplace enforced NO cap at all — a user could exceed
    // maxGroomsPerUser via the marketplace path entirely (sequentially AND
    // concurrently). This read is TOCTOU on its own, so it is NOT the
    // authoritative guard (the in-tx post-lock re-count below is); it only
    // avoids opening a tx for an already-full user.
    // Equoria-bvddn.12: retired grooms keep their userId (schema.prisma —
    // retirement deliberately does not clear it) so they must be excluded
    // here or they count against the cap forever. Matches the rider/trainer
    // idiom (riderMarketplaceController.mjs, trainerMarketplaceController.mjs).
    const existingGroomCount = await prisma.groom.count({ where: { userId, retired: false } });
    if (existingGroomCount >= maxGroomsPerUser) {
      return res.status(400).json({
        success: false,
        code: staffHireRefusal.rosterCapReached,
        message: `You have reached the maximum limit of ${maxGroomsPerUser} grooms. Please release a groom before hiring a new one.`,
        data: { currentCount: existingGroomCount, maxAllowed: maxGroomsPerUser },
      });
    }

    // Equoria-6g8wm: atomic debit via shared helper inside the existing tx.
    // See trainerMarketplaceController for the full rationale on why the
    // legacy check-then-debit shape is unsafe under concurrent hires.
    let newGroom;
    let updatedUser;
    try {
      ({ newGroom, updatedUser } = await withRetryableTxMapping(
        prisma.$transaction(async tx => {
          const groom = await tx.groom.create({
            data: {
              userId,
              name: `${groomData.firstName} ${groomData.lastName}`,
              starLevel,
              personality: groomData.personality,
              experience: groomData.experience,
              sessionRate: Number(groomData.sessionRate),
              bio: groomData.bio,
              availability: JSON.stringify({ available: true }),
              hiredDate: new Date(),
              // Equoria-ypb7d.1: the age this groom entered the game at, drawn
              // uniformly from 18..24 and never recomputed. Note it is INDEPENDENT
              // of `groomData.experience`: the owner's ruling is a flat 18-24
              // band, and tying the draw to experience would make some grooms
              // older and so systematically closer to retiring — a merit-based
              // influence on retirement timing, which the owner's addendum
              // forbids outright.
              startAge: drawStartAge(),
            },
          });

          // Equoria-m9lz1: the game draws this groom's retirement age (50-65,
          // hidden from the player) once, here, in the same transaction as the
          // hire. Writes to `groom_retirement_schedules`; returns the age, which
          // is deliberately NOT propagated into the hire response.
          await ensureRetirementSchedule(tx, groom.id);

          // Owner rulings 2026-10-28 (q160, Equoria-xlw03): the groom's hidden growth
          // items are drawn now, once, in their own table; a Rookie shows none.
          await ensureGrowthProfileTx(tx, 'groom', groom.id);

          // Equoria-ypb7d.2: hiring opens an ENGAGEMENT, not an ownership. Same
          // transaction, so a rolled-back hire leaves no orphan row.
          await openEngagementTx(tx, groom.id, userId);

          // Equoria-kl16c: paired SystemAccount burn credit (money conservation).
          const moneyAfter = await debitMoneyOrThrow(tx, {
            userId,
            amount: hiringCost,
            systemAccount: systemAccountBurn,
            category: 'groomHireBurn',
            description: `Groom hire fee — ${groom.name}`,
            metadata: { groomId: groom.id, marketplaceId },
          });

          // Equoria-hduc5: authoritative roster-cap guard (mirrors hireGroom /
          // Equoria-n4m5j). debitMoneyOrThrow above row-locked the User row, so
          // concurrent same-user hires serialize through here and this count
          // observes every committed sibling hire. groom.create ran first, so
          // rosterCount INCLUDES this hire — if it now exceeds the cap the last
          // slot was already taken by a racing sibling; throw so the create +
          // debit roll back together (no over-cap groom, no charge).
          // Equoria-bvddn.12: exclude retired grooms — see the fast-path count above.
          const rosterCount = await tx.groom.count({ where: { userId, retired: false } });
          if (rosterCount > maxGroomsPerUser) {
            throw new CapExceededError(
              `You have reached the maximum limit of ${maxGroomsPerUser} grooms. Please release a groom before hiring a new one.`,
            );
          }

          const userUpdate = { money: moneyAfter };

          // Equoria-bvddn.19: remove the hired offer from the persisted list
          // INSIDE this transaction, compare-and-swapped against the exact
          // `offers` snapshot read before the transaction opened. If a
          // concurrent hire (same offer, a different offer, or a marketplace
          // refresh) already changed the row, zero rows match and the whole
          // hire — groom.create, retirement schedule, engagement, debit —
          // rolls back rather than double-charging or resurrecting an
          // already-hired offer.
          const updatedOffers = offers.filter((_, i) => i !== groomIndex);
          const offerClaim = await removeMarketplaceOfferCas(tx, {
            userId,
            staffType,
            expectedOffers: offers,
            updatedOffers,
          });
          if (offerClaim !== 1) {
            throw new StaleOfferError(
              'This groom was already hired or the marketplace changed. Please refresh and try again.',
            );
          }

          // Equoria-26wuo: migrated to recordTransactionTx(tx, opts). tx is
          // structurally required (first arg); the service reads the
          // authoritative balanceAfter inside the same tx, so the caller no
          // longer supplies it. moneyAfter from debitMoneyOrThrow is kept
          // purely as the response-shape value (remainingMoney in the
          // 200 envelope) — the ledger row's balanceAfter is sourced
          // independently inside the service.
          await recordTransactionTx(tx, {
            userId,
            type: 'debit',
            amount: hiringCost,
            category: 'groomHire',
            description: `Hired groom ${groom.name}`,
            metadata: { groomId: groom.id, marketplaceId },
          });

          return { newGroom: groom, updatedUser: userUpdate };
        }),
        { message: 'The marketplace is busy right now, please retry in a moment.' },
      ));
    } catch (txErr) {
      // Equoria-hduc5: the post-lock re-count rejected an over-cap racing hire.
      // The groom.create + debit rolled back atomically (user left at exactly
      // maxGroomsPerUser, not charged). Same cap-400 envelope as the fast-path.
      if (txErr instanceof CapExceededError) {
        return res.status(400).json({
          success: false,
          code: staffHireRefusal.rosterCapReached,
          message: txErr.message,
          data: { currentCount: maxGroomsPerUser, maxAllowed: maxGroomsPerUser },
        });
      }
      if (txErr instanceof InsufficientFundsError) {
        return res.status(400).json({
          success: false,
          code: staffHireRefusal.insufficientFunds,
          message: `Insufficient funds. Hiring costs $${hiringCost} (one week upfront)`,
          data: { required: hiringCost },
        });
      }
      // Equoria-bvddn.19: the in-tx CAS lost the offer to a concurrent hire or
      // refresh. groom.create + debit + ledger rolled back atomically (no
      // orphan groom, no charge). Surface as 409 so the client re-fetches the
      // marketplace before retrying.
      if (txErr instanceof StaleOfferError) {
        return res.status(409).json({ success: false, message: txErr.message, data: null });
      }
      throw txErr;
    }

    logger.info(`[groomMarketplace] User ${userId} hired groom ${newGroom.id} for $${hiringCost}`);

    res.status(201).json({
      success: true,
      message: 'Groom hired successfully',
      data: {
        groom: publicStaffRow('groom', {
          ...newGroom,
          sessionRate: Number(newGroom.sessionRate),
        }),
        cost: hiringCost,
        remainingMoney: updatedUser.money,
      },
    });
  } catch (error) {
    // Equoria-7x9po: surface the retryable 503 from withRetryableTxMapping.
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[groomMarketplace] Error hiring groom: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to hire groom', data: null });
  }
}

/**
 * Test-only helper: backdates a user's marketplace lastRefresh to Unix epoch
 * so the free-refresh window appears expired immediately, eliminating real-time waits.
 * No-op outside of test environment.
 * @param {string} userId - The user whose marketplace to expire
 */
export async function forceExpireMarketplace(userId) {
  if (process.env.NODE_ENV !== 'test') {
    return;
  }
  await prisma.staffMarketplaceState.updateMany({
    where: { userId, staffType },
    data: { lastRefresh: new Date(0) },
  });
}

/**
 * Get marketplace statistics
 */
export async function getMarketplaceStats(req, res) {
  try {
    const userId = req.user.id;

    const record = await prisma.staffMarketplaceState.findUnique({
      where: { userIdStaffType: { userId, staffType } },
    });

    if (!record) {
      return res.status(200).json({
        success: true,
        message: 'No marketplace data available',
        data: {
          totalGrooms: 0,
          lastRefresh: 'never',
          refreshCount: 0,
          starLevelDistribution: {},
        },
      });
    }

    const offers = Array.isArray(record.offers) ? record.offers : [];
    const starLevelDistribution = {};

    offers.forEach(groom => {
      const starLevel = cachedGroomStarLevel(groom);
      starLevelDistribution[starLevel] = (starLevelDistribution[starLevel] || 0) + 1;
    });

    res.status(200).json({
      success: true,
      message: 'Marketplace statistics retrieved successfully',
      data: {
        totalGrooms: offers.length,
        lastRefresh: record.lastRefresh,
        refreshCount: record.refreshCount,
        starLevelDistribution,
        config: {
          refreshIntervalHours: marketplaceConfig.refreshIntervalHours,
          premiumRefreshCost: marketplaceConfig.premiumRefreshCost,
          defaultSize: marketplaceConfig.defaultMarketplaceSize,
        },
      },
    });
  } catch (error) {
    logger.error(`[groomMarketplace] Error getting marketplace stats: ${error.message}`);
    res
      .status(500)
      .json({ success: false, message: 'Failed to get marketplace statistics', data: null });
  }
}
