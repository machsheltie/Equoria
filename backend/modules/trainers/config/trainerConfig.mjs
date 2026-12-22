/**
 * Trainer module configuration (Equoria-oey96.8).
 *
 * SINGLE source of truth for the trainer roster cap. Enforced on the hire path
 * (trainerMarketplaceController.hireTrainerFromMarketplace) via a pre-tx
 * fast-path count PLUS an authoritative post-lock in-tx re-count of NON-retired
 * trainers, mirroring the landed groom pattern (Equoria-n4m5j / hduc5).
 *
 * The cap SCALES BY PLAYER LEVEL (User.level). Owner rulings 2026-10-28 (q222 and q245,
 * Equoria-asmsy): "2 for level 1, then +1 per level, up to 10", and the level is the
 * player's own level, not the stable level, so a player reaches 10 trainers at level 9.
 * This replaces the 2026-07-07 table keyed by stable level (1/2/3/4/5). The trainer page
 * reads the same number from GET /api/v1/trainers/roster-cap, so the page and the hire
 * refusal can never disagree.
 */

// The limit itself is the one staff rule, shared with grooms (Equoria-14r6q):
// backend/constants/staffRosterCap.mjs.
export {
  staffRosterCapMax as trainerRosterCapMax,
  getStaffRosterCapForPlayerLevel as getTrainerRosterCap,
} from '../../../constants/staffRosterCap.mjs';
