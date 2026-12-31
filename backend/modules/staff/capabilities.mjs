/**
 * Staff capability map and actionable-target guard (Equoria-puj1e.2)
 *
 * Pure policy: no database access. Callers pass the actor id and the target
 * user record; this module decides whether the staff action may proceed.
 *
 * Owner ruling 2026-10-23 (Equoria-4tleh): three staff levels, held in the
 * existing `User.role` string — `owner` (Head Admin, the project owner),
 * `admin`, `moderator`. The owner holds every admin capability plus the
 * owner-only ones. Only the owner and admins use the News Desk (`news.post`);
 * only the owner sees hidden traits (`traits.hidden.view`).
 *
 * News post types (owner answers 2026-10-23, Equoria-wbt8l): one capability
 * per staff-written type, `news.<postType>`. Seasonal events, Head Admin
 * letters, updates and contests are the owner's alone; an Admin writes their
 * own letter (`news.adminLetter`, which the owner also holds as an admin
 * capability); moderators write nothing. `news.manageAll` lets the owner edit
 * or remove any staff post, not only her own. This module is the single
 * policy: staff routes ask through requireStaffCapability, the legacy admin
 * gates through satisfiesRole (requireRole in middleware/auth.mjs) and inline
 * checks through can().
 */

import AppError from '../../errors/AppError.mjs';

export const staffRoles = Object.freeze(['moderator', 'admin', 'owner']);

const MODERATOR = [
  'warn',
  'freeze',
  'ban.account',
  // Owner ruling 2026-10-23 (Equoria-i1hgt): moderators may also issue IP and
  // device bans; admins and the owner inherit them from this list.
  'ban.ip',
  'ban.device',
  'rename',
  'post.moderate',
  'post.review',
  // Owner ruling q382 (2026-11-18, Equoria-puj1e.3): players' reports of forum posts
  // go to the moderators, who resolve or dismiss them.
  'report.review',
  'ticket.file',
  'log.view.own',
];
const adminOnly = [
  'ticket.resolve',
  'log.view.all',
  'view.identity',
  // Owner ruling q101 (2026-10-26, Equoria-w47x7): the Owner and Admins lift any
  // freeze or ban early; moderators cannot undo.
  'conduct.lift',
  'horse.admin',
  'news.post',
  'news.adminLetter',
  // Equoria-4q02c (owner ruling q01): a show entry's recorded luck roll and
  // score inputs are for the Owner and Admins only, never moderators or players.
  'results.scoreInputs.view',
  // Equoria-x5n89 (owner rulings q123-q125): which accounts share a device, and the
  // internet addresses seen with more than four accounts. Never moderators or players.
  'accounts.linked.view',
  // Owner ruling q381 (2026-11-18, Equoria-puj1e.3): only the Owner and Admins add or
  // remove words on the forum's blocked-word and review-word lists. Never moderators.
  'words.manage',
  // Equoria-g222x (CH18-F3): pinning or unpinning forum threads is admin/owner only.
  'thread.pin',
];
const ownerOnly = [
  // Owner ruling q76 (2026-10-26, Equoria-i1hgt): only the owner manages ALL staff
  // roles, appointing and removing admins and moderators alike, in the Steward's
  // Office. Admins no longer promote or revoke moderators.
  'roles.manage',
  // Equoria-ehlbj (owner ruling 2026-10-23, q29/q30/q41; narrows Equoria-c7mx0.1,
  // which listed quarantined shows for admins too): quarantined shows are visible
  // to the Owner alone. One capability covers Diagnose and the two-step Run Show.
  'shows.quarantine.view',
  'shows.quarantine.resolve',
  'traits.hidden.view',
  'news.seasonalEvent',
  'news.headAdminLetter',
  'news.update',
  'news.contest',
  'news.manageAll',
  // Owner ruling q262 (2026-10-28, Equoria-opdt7): the manual groom payday is the
  // owner's alone, behind the emailed check-in. Players still pay their own grooms.
  'payroll.run',
  // Owner ruling q158 (2026-10-28, Equoria-brh8c): the Owner/Head Admin alone sees
  // payroll failures per groom or rider (Diagnose, Test run, Re-run) and the server's
  // memory and speed. Never admins, moderators or players.
  'payroll.diagnose',
  'server.health.view',
  // Owner ruling q341 (2026-11-03, Equoria-a7f1p): the two tools that change a
  // horse's age (set one horse's age; age every horse now) are kept for the Owner
  // alone, in the Steward's Office. Their routes are gated requireRole('owner').
  'horses.age.set',
  // Owner rulings q377/q378 (2026-11-18, Equoria-puj1e.5): holding the nightly jobs
  // and giving outage time back are the owner's alone; moderators and admins never
  // see them. Apply and undo also need a fresh emailed code each time.
  'jobs.hold',
  'time-back',
  // Owner rulings 2026-12-11 (Q-DESK-572, 579; Equoria-m1wpx) and 4m2ca E-07: only the Head
  // Admin schedules seasonal content: a month's theme and each week's tasks and reward.
  'seasonal.schedule',
  // Owner ruling chat-1224-club-founding (2026-12-24, Equoria-nsgsk): only the owner creates
  // clubs. Never admins, moderators or players.
  'clubs.create',
  // Owner rulings Q-DESK-468, 618 and 619 (Equoria-li9s4.2): only the owner gives a player Premium
  // Tokens or takes them back.
  'premium.tokens',
  // Owner ruling Q-DESK-1044 (2026-12-22, Equoria-hoawb.3): before real payments exist, only the
  // owner gives Premium, extends it, changes its level or ends it.
  'premium.membership',
];

// Private and frozen (STAFF-CR-12): no importer can reach a mutable copy of
// the policy. Callers ask through hasCapability and capabilitiesFor only.
const ADMIN = [...MODERATOR.filter(c => c !== 'ticket.file'), ...adminOnly];
const roleCapabilities = Object.freeze({
  moderator: Object.freeze([...MODERATOR]),
  admin: Object.freeze([...ADMIN]),
  owner: Object.freeze([...ADMIN, ...ownerOnly]),
});

/** The role's own frozen list, or null. Inherited keys are never roles. */
function listFor(role) {
  return typeof role === 'string' && Object.hasOwn(roleCapabilities, role)
    ? roleCapabilities[role]
    : null;
}

/**
 * True only for the three staff roles. Never throws.
 * @param {unknown} role
 * @returns {boolean}
 */
export function isStaffRole(role) {
  return staffRoles.includes(role);
}

/**
 * Whether a role holds a capability. Unknown roles and unknown capabilities
 * return false. Only own properties are consulted, so inherited keys such as
 * 'constructor' or '__proto__' are never treated as roles.
 * @param {unknown} role
 * @param {unknown} cap
 * @returns {boolean}
 */
export function hasCapability(role, cap) {
  return listFor(role)?.includes(cap) ?? false;
}

/**
 * A fresh frozen copy of a role's capabilities; empty for any other role.
 * @param {unknown} role
 * @returns {readonly string[]}
 */
export function capabilitiesFor(role) {
  return Object.freeze([...(listFor(role) ?? [])]);
}

/**
 * Whether an account (anything with a `role`, e.g. `req.user`) holds a
 * capability. Missing accounts and roles fail closed.
 * @param {{ role?: unknown } | null | undefined} user
 * @param {unknown} cap
 * @returns {boolean}
 */
export function can(user, cap) {
  return hasCapability(user?.role, cap);
}

/**
 * The staff roles holding a capability, in staffRoles order (frozen).
 * @param {unknown} cap
 * @returns {readonly string[]}
 */
export function rolesWithCapability(cap) {
  return Object.freeze(staffRoles.filter(role => hasCapability(role, cap)));
}

/**
 * Whether an account's role satisfies a required role (requireRole): its own
 * role, or a staff role holding every capability of the required staff role.
 * So the owner passes every admin gate; no other role is widened (an admin
 * lacks ticket.file, so it does not pass a moderator gate, and nobody but the
 * owner passes an owner gate).
 * @param {unknown} role the account's role
 * @param {unknown} required the role the gate names
 * @returns {boolean}
 */
export function satisfiesRole(role, required) {
  if (typeof role !== 'string' || role === '' || typeof required !== 'string') {
    return false;
  }
  if (role === required) {
    return true;
  }
  const needed = listFor(required);
  const held = listFor(role);
  return needed !== null && held !== null && needed.every(cap => held.includes(cap));
}

/**
 * Throws 403 when a staff tool may not act on the target: the actor is the
 * target, or the target is itself a staff account.
 * @param {{ actorId: string, targetUser: { id: string, role: string } }} params
 * @returns {void}
 */
export function assertActionableTarget({ actorId, targetUser }) {
  if (targetUser.id === actorId || isStaffRole(targetUser.role)) {
    throw new AppError('Staff tools cannot act on this account', 403);
  }
}

const targetRefusals = Object.freeze({
  owner: Object.freeze({
    code: 'staffTargetOwner',
    message: 'No one can act on the owner.',
  }),
  staff: Object.freeze({
    code: 'staffTargetStaff',
    message: 'Moderators and admins cannot act on another moderator or admin.',
  }),
  self: Object.freeze({
    code: 'staffTargetSelf',
    message: 'You cannot act on your own account.',
  }),
});

/**
 * The refusal for a staff action on a target account, or null when the action
 * may proceed (owner ruling 2026-10-23, Equoria-i1hgt): nobody can act on the
 * owner, and a moderator or admin can never act on another moderator or admin
 * (only the owner can). Acting on oneself is refused too. The refusal carries a
 * machine code for the API and an authored message, never the code, for a person.
 * Pure policy, like assertActionableTarget; callers pass the actor and the
 * target as read under their own lock.
 * @param {{ actor: { id: string, role: string }, targetUser: { id: string, role: string } }} params
 * @returns {{ code: string, message: string } | null}
 */
export function staffTargetRefusal({ actor, targetUser }) {
  if (targetUser.role === 'owner') {
    return targetRefusals.owner;
  }
  if (targetUser.id === actor.id) {
    return targetRefusals.self;
  }
  if (isStaffRole(targetUser.role) && actor.role !== 'owner') {
    return targetRefusals.staff;
  }
  return null;
}
