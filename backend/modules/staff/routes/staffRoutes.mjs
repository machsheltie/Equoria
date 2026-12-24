/**
 * Staff routes (Equoria-puj1e.1)
 *
 * Mounted at /api/v1/staff on the staff router, which applies
 * authenticateToken + csrfProtection. Every route names its guard inline:
 * requireStaffRole for the two check-in paths and GET /me, and
 * requireStaffCapability(cap) for everything else. The doctrine check
 * (scripts/doctrine-checks/check-staff-routes-guarded.mjs) parses this file:
 * keep each route a plain `router.<method>('<path>', ...middleware, handler)`
 * statement whose guard is a direct argument with literal capability names.
 */

import express from 'express';
import {
  requireAnyStaffCapability,
  requireFreshStaffProof,
  requireStaffCapability,
  requireStaffRole,
} from '../middleware/requireStaffCapability.mjs';
import {
  getStaffMe,
  requestCheckin,
  verifyCheckin,
} from '../controllers/staffCheckinController.mjs';
import { getStaffLog, getStaffLogActors } from '../controllers/staffLogController.mjs';
import {
  changeTicketStatus,
  createTicket,
  getTicketById,
  getTickets,
  replyToTicket,
} from '../controllers/staffTicketController.mjs';
import { listStaff, lookupUser, setUserRole } from '../controllers/staffRolesController.mjs';
import {
  banAccount,
  banDevice,
  banIp,
  freezePlayer,
  liftAccount,
  liftDevice,
  liftIp,
  getConductRecord,
  lookupPlayer,
  warnPlayer,
  coolDownPosting,
} from '../controllers/staffConductController.mjs';
import {
  lookupHorse,
  lookupShow,
  renameHorse,
  renamePlayer,
  renameShow,
} from '../controllers/staffRenameController.mjs';
import {
  acceptHeldPost,
  editPost,
  listHeldPosts,
  rejectHeldPost,
  removePost,
} from '../controllers/staffForumController.mjs';
import {
  addForumWord,
  listForumWords,
  removeForumWord,
} from '../controllers/staffForumWordsController.mjs';
import {
  dismissForumReport,
  listForumReports,
  resolveForumReport,
} from '../controllers/staffForumReportsController.mjs';
import { createStaffClub } from '../controllers/staffClubsController.mjs';
import {
  getFlaggedAddresses,
  getLinkedAccounts,
  getLoginHistory,
} from '../controllers/staffLinkedAccountsController.mjs';
import {
  diagnoseShow,
  fileShow,
  getQuarantinedShows,
  getShowScoreInputs,
  testRunShow,
  runShow,
} from '../controllers/staffShowsController.mjs';
import { runGroomPayroll } from '../controllers/staffPayrollController.mjs';
import {
  diagnosePayroll,
  filePayroll,
  getPayrollFailures,
  rerunPayroll,
  searchPayroll,
  testRunPayroll,
} from '../controllers/staffPayrollDiagnosticsController.mjs';
import {
  fileServerHealth,
  getServerHealth,
  getServerJobHealth,
  getServerJobStatus,
  getServerLiveConnections,
} from '../controllers/staffServerHealthController.mjs';
import {
  applyTimeBackHandler,
  getJobHold,
  getTimeBackPreview,
  getTimeBacks,
  holdJobs,
  releaseJobs,
  sendTimeBackCode,
  undoTimeBackHandler,
} from '../controllers/staffTimeBackController.mjs';
import { lookupHorsesHandler } from '../controllers/staffHorseLookupController.mjs';

const router = express.Router();

router.post('/checkin/request', requireStaffRole, requestCheckin);
router.post('/checkin/verify', requireStaffRole, verifyCheckin);
router.get('/me', requireStaffRole, getStaffMe);
// Admin sees every entry; a moderator is forced to their own.
router.get('/log', requireStaffCapability('log.view.own'), getStaffLog);
// Admin only: everyone who has ever written to the log, for the actor filter.
router.get('/log/actors', requireStaffCapability('log.view.all'), getStaffLogActors);
// Owner only (q76). /roles/lookup is registered before the /roles/:userId catch-all.
router.get('/roles', requireStaffCapability('roles.manage'), listStaff);
router.post('/roles/lookup', requireStaffCapability('roles.manage'), lookupUser);
router.post('/roles/:userId', requireStaffCapability('roles.manage'), setUserRole);

// Player conduct (Equoria-w47x7, owner ruling q77): warn, freeze 1/3/7 days, ban the
// account, ban the IP or device. Moderators, admins and the owner; the actor-versus-
// target rules are staffTargetRefusal's, applied under the target's row lock.
// /conduct/lookup is registered before the /conduct/:userId catch-all.
router.post('/conduct/lookup', requireStaffCapability('warn'), lookupPlayer);
router.get('/conduct/:userId', requireStaffCapability('warn'), getConductRecord);
router.post('/conduct/:userId/warn', requireStaffCapability('warn'), warnPlayer);
router.post('/conduct/:userId/freeze', requireStaffCapability('freeze'), freezePlayer);
router.post('/conduct/:userId/ban/account', requireStaffCapability('ban.account'), banAccount);
router.post('/conduct/:userId/ban/ip', requireStaffCapability('ban.ip'), banIp);
router.post('/conduct/:userId/ban/device', requireStaffCapability('ban.device'), banDevice);

// Forum posting cooldown, 1 hour to 7 days (Equoria-puj1e.3, owner ruling q375).
router.post(
  '/conduct/:userId/posting-cooldown',
  requireStaffCapability('post.moderate'),
  coolDownPosting,
);

// Lifting (owner ruling q101): the Owner and Admins only; a moderator cannot undo.
router.post('/conduct/:userId/lift/account', requireStaffCapability('conduct.lift'), liftAccount);
router.post('/conduct/:userId/lift/ip', requireStaffCapability('conduct.lift'), liftIp);
router.post('/conduct/:userId/lift/device', requireStaffCapability('conduct.lift'), liftDevice);

// Owner and Admins (Equoria-x5n89, owner rulings q123-q125): accounts sharing a device
// with a player, and addresses seen with more than four accounts. Flags never block.
router.get(
  '/conduct/:userId/linked-accounts',
  requireStaffCapability('accounts.linked.view'),
  getLinkedAccounts,
);
// Owner and Admins (Equoria-puj1e.4, owner ruling q102): where a player signed in
// from in the last 90 days, and the accounts seen on the same addresses.
router.get(
  '/conduct/:userId/login-history',
  requireStaffCapability('view.identity'),
  getLoginHistory,
);
router.get(
  '/flagged-addresses',
  requireStaffCapability('accounts.linked.view'),
  getFlaggedAddresses,
);

// Content moderation (Equoria-puj1e.3, owner rulings q375/q376): rename a horse, a
// show or a player; edit or remove a forum post; accept or reject held posts.
router.get('/content/horses/:horseId', requireStaffCapability('rename'), lookupHorse);
router.post('/content/horses/:horseId/rename', requireStaffCapability('rename'), renameHorse);
router.get('/content/shows/:showId', requireStaffCapability('rename'), lookupShow);
router.post('/content/shows/:showId/rename', requireStaffCapability('rename'), renameShow);
router.post('/content/players/rename', requireStaffCapability('rename'), renamePlayer);
router.post('/forum/posts/:postId/edit', requireStaffCapability('post.moderate'), editPost);
router.post('/forum/posts/:postId/remove', requireStaffCapability('post.moderate'), removePost);
router.get('/forum/held', requireStaffCapability('post.review'), listHeldPosts);
router.post('/forum/held/:postId/accept', requireStaffCapability('post.review'), acceptHeldPost);
router.post('/forum/held/:postId/reject', requireStaffCapability('post.review'), rejectHeldPost);

// The forum's word lists (Equoria-puj1e.3, owner rulings q380/q381): the Owner and
// Admins only; whole words, ignoring capitals. Blocked refuses, review holds.
router.get('/forum/words', requireStaffCapability('words.manage'), listForumWords);
router.post('/forum/words', requireStaffCapability('words.manage'), addForumWord);
router.post('/forum/words/:wordId/remove', requireStaffCapability('words.manage'), removeForumWord);

// Owner only (Equoria-nsgsk, owner ruling chat-1224-club-founding): the one way a club is made.
router.post('/clubs', requireStaffCapability('clubs.create'), createStaffClub);

// Players' reports of forum posts (Equoria-puj1e.3, owner ruling q382): moderators,
// admins and the owner resolve or dismiss each open report.
router.get('/forum/reports', requireStaffCapability('report.review'), listForumReports);
router.post(
  '/forum/reports/:reportId/resolve',
  requireStaffCapability('report.review'),
  resolveForumReport,
);
router.post(
  '/forum/reports/:reportId/dismiss',
  requireStaffCapability('report.review'),
  dismissForumReport,
);

// Tickets: moderators file; both roles read and reply (a moderator only on
// their own); only the admin changes status. Capability lists stay inline
// literals so the doctrine check can read them.
router.post('/tickets', requireStaffCapability('ticket.file'), createTicket);
router.get('/tickets', requireAnyStaffCapability(['ticket.file', 'ticket.resolve']), getTickets);
router.get(
  '/tickets/:id',
  requireAnyStaffCapability(['ticket.file', 'ticket.resolve']),
  getTicketById,
);
router.post(
  '/tickets/:id/replies',
  requireAnyStaffCapability(['ticket.file', 'ticket.resolve']),
  replyToTicket,
);
router.post('/tickets/:id/status', requireStaffCapability('ticket.resolve'), changeTicketStatus);

// Owner only (Equoria-ehlbj, rulings q29/q30/q41): shows quarantined after 3 failed
// executions (Equoria-c7mx0.1) or 3 failed payouts (Equoria-o1vns), and the tools to
// resolve them: Diagnose (a report to copy), Test run (always rolled back), and Run Show,
// which a passed test run on the deployed commit unlocks (Equoria-yqi49).
router.get(
  '/shows/quarantined',
  requireStaffCapability('shows.quarantine.view'),
  getQuarantinedShows,
);
router.get(
  '/shows/quarantined/:showId/diagnose',
  requireStaffCapability('shows.quarantine.resolve'),
  diagnoseShow,
);
router.post(
  '/shows/quarantined/:showId/test-run',
  requireStaffCapability('shows.quarantine.resolve'),
  testRunShow,
);
router.post(
  '/shows/quarantined/:showId/run',
  requireStaffCapability('shows.quarantine.resolve'),
  runShow,
);
// File for Claude Code (Equoria-brh8c, q234): the redacted report, filed once per failure.
router.post(
  '/shows/quarantined/:showId/file',
  requireStaffCapability('shows.quarantine.resolve'),
  fileShow,
);

// Owner and admins: the luck roll and score inputs recorded per entry
// (Equoria-4q02c, owner ruling q01). Never moderators or players.
router.get(
  '/shows/:showId/score-inputs',
  requireStaffCapability('results.scoreInputs.view'),
  getShowScoreInputs,
);

// Owner only (Equoria-opdt7, owner ruling q262): run the weekly groom payday by hand.
router.post('/payroll/grooms/run', requireStaffCapability('payroll.run'), runGroomPayroll);

// Owner only (Equoria-brh8c, owner ruling q158): payroll failures per groom or rider,
// Diagnose (a report to copy), Test run (always rolled back) and Re-run, which a passed
// test run on the deployed commit unlocks; and the server's memory and speed.
router.get('/payroll/staff', requireStaffCapability('payroll.diagnose'), searchPayroll);
router.get(
  '/payroll/:staffType/:staffId/failures',
  requireStaffCapability('payroll.diagnose'),
  getPayrollFailures,
);
router.get(
  '/payroll/:staffType/:staffId/diagnose',
  requireStaffCapability('payroll.diagnose'),
  diagnosePayroll,
);
router.post(
  '/payroll/:staffType/:staffId/failures/:failureId/test-run',
  requireStaffCapability('payroll.diagnose'),
  testRunPayroll,
);
router.post(
  '/payroll/:staffType/:staffId/failures/:failureId/rerun',
  requireStaffCapability('payroll.diagnose'),
  rerunPayroll,
);
router.post(
  '/payroll/:staffType/:staffId/file',
  requireStaffCapability('payroll.diagnose'),
  filePayroll,
);
router.get('/server-health', requireStaffCapability('server.health.view'), getServerHealth);
router.post('/server-health/file', requireStaffCapability('server.health.view'), fileServerHealth);
// Owner only (owner ruling q158, Equoria-s6cd0): moved here from the admin tools
// GET /admin/cron/status, /admin/cron/health and /admin/sse/metrics.
router.get(
  '/server-health/job-status',
  requireStaffCapability('server.health.view'),
  getServerJobStatus,
);
router.get(
  '/server-health/job-health',
  requireStaffCapability('server.health.view'),
  getServerJobHealth,
);
router.get(
  '/server-health/live-connections',
  requireStaffCapability('server.health.view'),
  getServerLiveConnections,
);

// Owner only (Equoria-puj1e.5, owner rulings q377/q378): hold the nightly jobs, give
// outage time back and undo it. Apply and undo each need a fresh emailed code
// (requireFreshStaffProof), sent by POST /time-back/code; nothing else does.
router.get('/jobs/hold', requireStaffCapability('jobs.hold'), getJobHold);
router.post('/jobs/hold', requireStaffCapability('jobs.hold'), holdJobs);
router.post('/jobs/release', requireStaffCapability('jobs.hold'), releaseJobs);
router.get('/time-back', requireStaffCapability('time-back'), getTimeBacks);
router.get('/time-back/preview', requireStaffCapability('time-back'), getTimeBackPreview);
router.post('/time-back/code', requireStaffCapability('time-back'), sendTimeBackCode);
router.post(
  '/time-back/apply',
  requireStaffCapability('time-back'),
  requireFreshStaffProof('timeBackApply'),
  applyTimeBackHandler,
);
router.post(
  '/time-back/:timeBackId/undo',
  requireStaffCapability('time-back'),
  requireFreshStaffProof('timeBackUndo'),
  undoTimeBackHandler,
);

// Owner and Admins (Equoria-puj1e.5): look a horse up by number or name to check its
// clocks. Hidden traits are named for the Owner alone (traits.hidden.view).
router.get('/horses/lookup', requireStaffCapability('horse.admin'), lookupHorsesHandler);

export default router;
