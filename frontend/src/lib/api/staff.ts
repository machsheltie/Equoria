/**
 * Staff API client — the Steward's Office (Equoria-puj1e.1).
 *
 * Shapes mirror backend/modules/staff/controllers/*.mjs. Every request goes
 * through apiClient, which sends credentials (so the httpOnly, path-scoped
 * `staffDevice` cookie travels with each call) and the CSRF token on writes.
 *
 *   GET  /api/v1/staff/me                 → { role, capabilities, trusted }   (404 for non-staff)
 *   POST /api/v1/staff/checkin/request    → 202 { sent: true }
 *   POST /api/v1/staff/checkin/verify     → 200 { trusted: true }
 *   GET  /api/v1/staff/log?cursor         → { entries, nextCursor }
 *   GET  /api/v1/staff/log/actors         → { actors: StaffLogActor[] }   (admin only)
 *   GET  /api/v1/staff/roles              → { staff: StaffMember[] }
 *   POST /api/v1/staff/roles/lookup       → StaffMember
 *   POST /api/v1/staff/roles/:userId      → StaffMember (with the new role)
 *   POST /api/v1/staff/tickets            → 201 { ticket }
 *   GET  /api/v1/staff/tickets?status&cursor → { tickets, nextCursor }
 *   GET  /api/v1/staff/tickets/:id?before → { ticket (with a page of replies), olderRepliesCursor }
 *   POST /api/v1/staff/tickets/:id/replies → 201 { reply }
 *   POST /api/v1/staff/tickets/:id/status → { ticket }
 *   GET  /api/v1/staff/shows/quarantined  → { shows }                         (owner only)
 *   GET  /api/v1/staff/shows/quarantined/:id/diagnose → { diagnosis }         (owner only)
 *   POST /api/v1/staff/shows/quarantined/:id/test-run → { testRun }           (owner only)
 *   POST /api/v1/staff/shows/quarantined/:id/run      → { result }            (owner only)
 *   GET  /api/v1/staff/payroll/staff?type&q           → { staff }             (owner only)
 *   GET  /api/v1/staff/payroll/:type/:id/failures     → PayrollFailures       (owner only)
 *   GET  /api/v1/staff/payroll/:type/:id/diagnose     → { diagnosis }         (owner only)
 *   POST /api/v1/staff/payroll/:type/:id/failures/:fid/test-run → { testRun } (owner only)
 *   POST /api/v1/staff/payroll/:type/:id/failures/:fid/rerun    → { result }  (owner only)
 *   GET  /api/v1/staff/server-health                  → { health, filing }    (owner only)
 *   POST /api/v1/staff/shows/quarantined/:id/file | payroll/:type/:id/file | server-health/file
 *                                                     → { filing }            (owner only)
 *   POST /api/v1/admin/horses/:id/set-age { gameAge } → HorseAgeSet           (owner only, q341)
 *   POST /api/v1/admin/horses/age                     → HorseAgingRun         (owner only, q341)
 *   GET  /api/v1/admin/traits/definitions             → TraitRosterEntry[]    (owner only, Q-DESK-509)
 *   GET  /api/v1/admin/traits/analytics               → TraitRevealTotals     (owner only, Q-DESK-509)
 *   POST /api/v1/admin/traits/evaluate                → TraitPassRun          (owner only, Q-DESK-509)
 */

import { apiClient } from '../http/apiClient.js';

/** Owner ruling 2026-10-23 (Equoria-4tleh): three staff levels. */
export type StaffRole = 'moderator' | 'admin' | 'owner';
/** A role an account can hold; `user` is a plain player. */
export type AccountRole = 'user' | StaffRole;

export interface StaffMe {
  role: StaffRole;
  capabilities: string[];
  trusted: boolean;
}

/** Equoria-w47x7: a player's conduct standing and record (Steward's Office). */
export type ConductAction =
  | 'warn'
  | 'freeze'
  | 'ban/account'
  | 'ban/ip'
  | 'ban/device'
  | 'lift/account'
  | 'lift/ip'
  | 'lift/device'
  // Equoria-puj1e.3 (owner ruling q375): pause the player's forum posting.
  | 'posting-cooldown';

/** Posting cooldown lengths, in hours: 1 hour, 12 hours, 1, 3 or 7 days. */
export type CooldownHours = 1 | 12 | 24 | 72 | 168;

export interface ConductEntry {
  id: number;
  kind: 'warning' | 'freeze' | 'ban' | 'lift' | 'postingCooldown';
  reason: string;
  issuedByRole: string;
  freezeDays: number | null;
  endsAt: string | null;
  createdAt: string;
}

export interface ConductRecordView {
  player: StaffMember;
  standing: { state: 'good' | 'frozen' | 'banned'; endsAt?: string };
  records: ConductEntry[];
}

/** Equoria-x5n89: another account seen on a device this player used. */
export interface LinkedAccount {
  id: string;
  username: string;
  role: AccountRole;
  sharedDevices: number;
  lastSeenAt: string;
}

export interface LinkedAccountsView {
  player: StaffMember;
  accounts: LinkedAccount[];
}

/** Equoria-puj1e.4: one address and device a player signed in from (90 days). */
export interface LoginSighting {
  ipAddress: string;
  /** The player's devices numbered in the order first used; never the device id. */
  device: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

/** Another account seen on one of the player's addresses; a lead, never a block. */
export interface SameAddressAccount {
  id: string;
  username: string;
  role: AccountRole;
  sharedAddresses: string[];
  lastSeenAt: string;
}

export interface LoginHistoryView {
  player: StaffMember;
  sightings: LoginSighting[];
  sameAddress: SameAddressAccount[];
}

/** An internet address seen with more than four accounts; a flag, never a block. */
export interface FlaggedAddress {
  ipAddress: string;
  accountCount: number;
  accounts: Array<{ id: string; username: string; role: AccountRole }>;
}

export interface StaffLogEntry {
  id: number;
  actorId: string;
  actorRole: string;
  capability: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  outcome: 'succeeded' | 'failed' | string;
  error: string | null;
  reversesId: number | null;
  createdAt: string;
}

export interface StaffLogPage {
  entries: StaffLogEntry[];
  nextCursor: number | null;
}

/** Ledger filters; only an account holding log.view.all may widen past itself. */
export interface StaffLogFilter {
  actorId?: string;
  capability?: string;
}

/** Someone who has written to the ledger; username is null once the account is erased. */
export interface StaffLogActor {
  id: string;
  username: string | null;
}

export interface StaffMember {
  id: string;
  username: string;
  role: AccountRole;
}

export type TicketTargetType = 'user' | 'post' | 'horse' | 'show';
export type TicketStatus = 'open' | 'inProgress' | 'resolved' | 'declined';

export interface StaffTicket {
  id: number;
  /** Null once the filing account is erased (Equoria-2yugk): a former steward. */
  filedById: string | null;
  filedBy?: { id: string; username: string } | null;
  targetType: TicketTargetType;
  targetId: string;
  /** Player targets only: their current username, or null when the account is gone. */
  targetUsername?: string | null;
  category: string;
  note: string;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
}

export interface StaffTicketReply {
  id: number;
  ticketId: number;
  /** Null once the author's account is erased (Equoria-2yugk): a former steward. */
  authorId: string | null;
  author: { id: string; username: string } | null;
  body: string;
  createdAt: string;
}

export interface StaffTicketWithReplies extends StaffTicket {
  /** One page of replies, oldest first: the latest page unless `before` was given. */
  replies: StaffTicketReply[];
}

/** One page of the ticket list, newest first; nextCursor is null on the last page. */
export interface StaffTicketPage {
  tickets: StaffTicket[];
  nextCursor: string | null;
}

/** A ticket with one page of replies; olderRepliesCursor is null when none are earlier. */
export interface StaffTicketThreadPage {
  ticket: StaffTicketWithReplies;
  olderRepliesCursor: string | null;
}

/** A player is named by `targetUsername` or by `targetId`; every other target by `targetId`. */
export interface FileTicketPayload {
  targetType: TicketTargetType;
  targetId?: string;
  targetUsername?: string;
  category: string;
  note: string;
}

/** A show held back after three failed runs (Equoria-ehlbj). */
export interface QuarantinedShow {
  id: number;
  name: string;
  discipline: string;
  showType: string;
  closeDate: string | null;
  executionAttempts: number;
  prizeEscrow: number;
  feeEscrow: number;
  entryCount: number;
  updatedAt: string;
  /** The newest test run, when the newest tool use was one (Equoria-yqi49). */
  lastTestRun: { testedAt: string; passed: boolean; sameCommit: boolean } | null;
  /** A passed test run on the code running now unlocks Run Show. */
  runShowReady: boolean;
}

/** A test run: the real settlement, rolled back; nothing moved (Equoria-yqi49). */
export type QuarantinedShowTestRun =
  | {
      showId: number;
      passed: true;
      testedAt: string;
      commitSha: string | null;
      name: string;
      kind: 'unexecuted' | 'halfSettled';
      attempts: number;
      entryCount: number;
      placements: Array<{
        placement: number;
        horseId: number;
        horseName: string | null;
        ownerName: string | null;
        score: number;
        prize: number;
      }>;
      prizeToPlacings: number;
      unpaidPrizeShareToHost: number;
      entryFeesToHost: number;
      /** False for a show the game holds, and for one whose host is gone: nobody receives the rest. */
      hasHost: boolean;
      /** Entry fees and unwon prize that leave the game (Equoria-4m2ca.6). */
      coinsBurned: number;
      coinsIn: number;
      coinsOut: number;
    }
  | { showId: number; passed: false; error: string; commitSha: string | null };

/** The report handed to Claude Code or Codex (Markdown text). */
export interface QuarantinedShowDiagnosis {
  showId: number;
  commitSha: string | null;
  report: string;
}

/** Equoria-brh8c (q234): a report filed for Claude Code, once per failure. */
export interface OwnerFiling {
  filed: boolean;
  filingId: number | null;
  filedAt: string | null;
  imported: boolean;
  beadId: string | null;
  /** Only on a filing request: true when it was already filed before. */
  alreadyFiled?: boolean;
}

/** Equoria-brh8c: the owner's payroll diagnostics pick a groom or a rider. */
export type PayrollStaffType = 'groom' | 'rider';

/** What a payroll replay did, or would do. The page puts each in words. */
export type PayrollOutcome =
  | 'paid'
  | 'alreadyPaid'
  | 'notEnoughCoins'
  | 'weekEnded'
  | 'alreadySettled'
  | 'cannotWork'
  | 'leftForHirePool'
  | 'cannotRide'
  | 'leftRoster'
  | 'stillUnpaid'
  | 'noLongerOnStaff'
  | 'hiredThatWeek'
  | 'nothingToReplay';

export interface PayrollStaffMember {
  staffType: PayrollStaffType;
  id: number;
  name: string;
  starLevel: string;
  employerId: string | null;
  employerName: string | null;
  onStaff: boolean;
  unpaidSince: string | null;
  failureCount?: number;
  lastFailureAt?: string | null;
}

export interface PayrollFailure {
  id: number;
  at: string;
  source: 'weeklySettlement' | 'manualPayroll' | 'testRun' | 'rerun' | null;
  weekKey: string | null;
  message: string | null;
  replayable: boolean;
}

export interface PayrollFailures {
  staffMember: PayrollStaffMember;
  failures: PayrollFailure[];
  lastTestRun: {
    failureId: number | null;
    testedAt: string;
    passed: boolean;
    sameCommit: boolean;
    outcome: PayrollOutcome | null;
  } | null;
  /** The failure a passed test run on the code running now has unlocked. */
  rerunReadyFailureId: number | null;
}

export type PayrollTestRun =
  | {
      failureId: number;
      passed: true;
      testedAt: string;
      commitSha: string | null;
      outcome: PayrollOutcome;
      amount: number;
    }
  | { failureId: number; passed: false; error: string; commitSha: string | null };

export interface PayrollDiagnosis {
  staffType: PayrollStaffType;
  staffId: number;
  commitSha: string | null;
  report: string;
}

/** q341: what setting one horse's age did. */
export interface HorseAgeSet {
  horseId: number;
  horseName: string;
  newAge: number;
}

/** q341: what aging every horse now did. */
export interface HorseAgingRun {
  totalProcessed: number;
  birthdaysFound: number;
  errors: number;
}

/** Owner ruling 2026-10-27 (q134): the five rarities. Players never see them (q112). */
export type TraitRarity = 'common' | 'uncommon' | 'rare' | 'legendary' | 'ultraRare';

/** Q-DESK-509: one roster trait as the owner's trait list shows it. */
export interface TraitRosterEntry {
  name: string;
  label: string;
  type: 'positive' | 'negative';
  rarity: TraitRarity;
  description: string | null;
}

/** Q-DESK-509: how many times traits have been revealed, all time. */
export interface TraitRevealTotals {
  total: number;
  byTraitName: Record<string, number>;
  byCategory: { positive: number; negative: number; unknown: number };
}

/** Q-DESK-509: what running tonight's trait pass now did. */
export interface TraitPassRun {
  skipped: string | null;
  horsesEvaluated: number;
  changes: number;
  errors: number;
}

/** Equoria-brh8c: the server's memory and speed, as the owner's panel shows them. */
export interface ServerHealth {
  commitSha: string | null;
  uptime: string;
  memory: {
    totalMb: number;
    usedMb: number;
    reservedMb: number;
    percentUsed: number;
    outsideMb: number;
    growing: boolean | null;
    watching: boolean;
    warnings: Array<{ at: string; serious: boolean; what: string }>;
    openTimers: number;
  };
  speed: {
    since: string;
    requests: number;
    overOneSecond: number;
    slowestRoutes: Array<{
      route: string;
      requests: number;
      averageMs: number;
      slowestMs: number;
      overOneSecond: number;
    }>;
    cachedAnswersPercent: number;
    averagePackingMs: number | null;
  };
  report: string;
}

const BASE = '/api/v1/staff';

export const staffApi = {
  me: () => apiClient.get<StaffMe>(`${BASE}/me`),
  requestCheckin: () => apiClient.post<{ sent: true }>(`${BASE}/checkin/request`, {}),
  verifyCheckin: (code: string) =>
    apiClient.post<{ trusted: true }>(`${BASE}/checkin/verify`, { code }),

  log: (filter: StaffLogFilter = {}, cursor?: number) => {
    const params = new URLSearchParams();
    if (filter.actorId) params.set('actorId', filter.actorId);
    if (filter.capability) params.set('capability', filter.capability);
    if (cursor !== undefined) params.set('cursor', String(cursor));
    const qs = params.toString();
    return apiClient.get<StaffLogPage>(`${BASE}/log${qs ? `?${qs}` : ''}`);
  },

  logActors: () => apiClient.get<{ actors: StaffLogActor[] }>(`${BASE}/log/actors`),

  listStaff: () => apiClient.get<{ staff: StaffMember[] }>(`${BASE}/roles`),
  lookupUser: (username: string) =>
    apiClient.post<StaffMember>(`${BASE}/roles/lookup`, { username }),
  setRole: (userId: string, role: 'moderator' | 'admin' | 'user', reason: string) =>
    apiClient.post<StaffMember>(`${BASE}/roles/${encodeURIComponent(userId)}`, { role, reason }),

  lookupConductPlayer: (username: string) =>
    apiClient.post<StaffMember>(`${BASE}/conduct/lookup`, { username }),
  conductRecord: (userId: string) =>
    apiClient.get<ConductRecordView>(`${BASE}/conduct/${encodeURIComponent(userId)}`),
  linkedAccounts: (userId: string) =>
    apiClient.get<LinkedAccountsView>(
      `${BASE}/conduct/${encodeURIComponent(userId)}/linked-accounts`
    ),
  loginHistory: (userId: string) =>
    apiClient.get<LoginHistoryView>(`${BASE}/conduct/${encodeURIComponent(userId)}/login-history`),
  flaggedAddresses: () =>
    apiClient.get<{ addresses: FlaggedAddress[] }>(`${BASE}/flagged-addresses`),
  conductAct: (
    userId: string,
    action: ConductAction,
    reason: string,
    days?: 1 | 3 | 7,
    hours?: CooldownHours
  ) =>
    apiClient.post<{ id: string }>(`${BASE}/conduct/${encodeURIComponent(userId)}/${action}`, {
      reason,
      ...(action === 'freeze' ? { days } : {}),
      ...(action === 'posting-cooldown' ? { hours } : {}),
    }),

  listTickets: (cursor?: string) =>
    apiClient.get<StaffTicketPage>(
      `${BASE}/tickets${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`
    ),
  getTicket: (id: number, before?: string) =>
    apiClient.get<StaffTicketThreadPage>(
      `${BASE}/tickets/${id}${before ? `?before=${encodeURIComponent(before)}` : ''}`
    ),
  fileTicket: (payload: FileTicketPayload) =>
    apiClient.post<{ ticket: StaffTicket }>(`${BASE}/tickets`, payload),
  replyToTicket: (id: number, body: string) =>
    apiClient.post<{ reply: StaffTicketReply }>(`${BASE}/tickets/${id}/replies`, { body }),
  setTicketStatus: (id: number, status: TicketStatus) =>
    apiClient.post<{ ticket: StaffTicket }>(`${BASE}/tickets/${id}/status`, { status }),

  listQuarantinedShows: () =>
    apiClient.get<{ shows: QuarantinedShow[] }>(`${BASE}/shows/quarantined`),
  diagnoseQuarantinedShow: (showId: number) =>
    apiClient.get<{ diagnosis: QuarantinedShowDiagnosis; filing: OwnerFiling }>(
      `${BASE}/shows/quarantined/${showId}/diagnose`
    ),
  fileQuarantinedShow: (showId: number) =>
    apiClient.post<{ filing: OwnerFiling }>(`${BASE}/shows/quarantined/${showId}/file`, {}),
  filePayroll: (staffType: PayrollStaffType, staffId: number) =>
    apiClient.post<{ filing: OwnerFiling }>(`${BASE}/payroll/${staffType}/${staffId}/file`, {}),
  fileServerHealth: () => apiClient.post<{ filing: OwnerFiling }>(`${BASE}/server-health/file`, {}),
  testRunQuarantinedShow: (showId: number) =>
    apiClient.post<{ testRun: QuarantinedShowTestRun }>(
      `${BASE}/shows/quarantined/${showId}/test-run`,
      {}
    ),
  searchPayrollStaff: (staffType: PayrollStaffType, query: string) =>
    apiClient.get<{ staff: PayrollStaffMember[] }>(
      `${BASE}/payroll/staff?type=${staffType}&q=${encodeURIComponent(query)}`
    ),
  payrollFailures: (staffType: PayrollStaffType, staffId: number) =>
    apiClient.get<PayrollFailures>(`${BASE}/payroll/${staffType}/${staffId}/failures`),
  diagnosePayroll: (staffType: PayrollStaffType, staffId: number) =>
    apiClient.get<{ diagnosis: PayrollDiagnosis; filing: OwnerFiling }>(
      `${BASE}/payroll/${staffType}/${staffId}/diagnose`
    ),
  testRunPayroll: (staffType: PayrollStaffType, staffId: number, failureId: number) =>
    apiClient.post<{ testRun: PayrollTestRun }>(
      `${BASE}/payroll/${staffType}/${staffId}/failures/${failureId}/test-run`,
      {}
    ),
  rerunPayroll: (staffType: PayrollStaffType, staffId: number, failureId: number) =>
    apiClient.post<{ result: { failureId: number; outcome: PayrollOutcome; amount: number } }>(
      `${BASE}/payroll/${staffType}/${staffId}/failures/${failureId}/rerun`,
      {}
    ),
  serverHealth: () =>
    apiClient.get<{ health: ServerHealth; filing: OwnerFiling }>(`${BASE}/server-health`),
  // Owner ruling q341 (2026-11-03): the two horse-age tools stay on the admin
  // routes, Owner only; the staff device cookie is scoped to all of /api/v1.
  setHorseAge: (horseId: number, gameAge: number) =>
    apiClient.post<HorseAgeSet>(`/api/v1/admin/horses/${horseId}/set-age`, { gameAge }),
  ageEveryHorse: () => apiClient.post<HorseAgingRun>('/api/v1/admin/horses/age', {}),
  // Owner ruling Q-DESK-509 A (2026-12-07): the three trait tools, Owner only.
  traitRoster: () => apiClient.get<TraitRosterEntry[]>('/api/v1/admin/traits/definitions'),
  traitRevealTotals: () => apiClient.get<TraitRevealTotals>('/api/v1/admin/traits/analytics'),
  runTraitPass: () => apiClient.post<TraitPassRun>('/api/v1/admin/traits/evaluate', {}),
  runQuarantinedShow: (showId: number) =>
    apiClient.post<{ result: { showId: number; status: 'completed'; settled: number } }>(
      `${BASE}/shows/quarantined/${showId}/run`,
      {}
    ),
};
