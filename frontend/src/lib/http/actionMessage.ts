/**
 * User-safe copy for a refused ACTION (hire, refresh, join, vote, post…).
 *
 * `userMessageFor` is the one mapping point for transport failures, but its
 * 4xx copy ("Please check the highlighted fields…") assumes the player just
 * filled in a form. A refused hire, join or vote has no highlighted fields, and
 * the backend answers a business refusal (roster full, already a member,
 * election closed) with the same 4xx class as bad input. These helpers let an
 * action name what a status means FOR ITS OWN REQUEST and fall through to the
 * shared copy for everything it does not name.
 *
 * Same discipline as `userMessageFor` and `staffErrorMessage`: classify by
 * `ApiError.statusCode`, never echo `error.message`
 * (FRONTEND_ASYNC_STATE_DOCTRINE §4).
 */

import { userMessageFor } from './userMessage.js';
import { isAnswerLost } from './answerInTime.js';
import { minActiveAgeYears, retirementAgeYears } from '../horseAgePolicy.js';

/** Copy an action supplies for the statuses it can name, keyed by HTTP status. */
export type ActionCopy = Partial<Record<number, string>>;

/**
 * Copy an action supplies for the machine-readable refusal codes it can name,
 * keyed by `ApiError.code`. A code says more than a status: two different
 * refusals can share a 400.
 */
export type ActionCodeCopy = Partial<Record<string, string>>;

function codeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  const code = (error as { code: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('statusCode' in error)) return undefined;
  const status = (error as { statusCode: unknown }).statusCode;
  return typeof status === 'number' ? status : undefined;
}

/**
 * The action's own copy for this failure, else the shared mapper's. A refusal
 * code the action names wins over the status copy; the status copy covers a
 * response with no code or a code the action does not name.
 * A network failure (0), expired session (401) and rate limit (429) always use
 * the shared copy: they say nothing about the action itself.
 */
export function actionMessageFor(
  error: unknown,
  copy: ActionCopy = {},
  codeCopy: ActionCodeCopy = {}
): string {
  const status = statusOf(error);
  if (status !== undefined && status !== 0 && status !== 401 && status !== 429) {
    const code = codeOf(error);
    const byCode = code ? codeCopy[code] : undefined;
    if (byCode) return byCode;
    const own = copy[status];
    if (own) return own;
  }
  return userMessageFor(error).message;
}

/**
 * Hiring from a staff marketplace. A 400 with no refusal code (an older server
 * answer) could be a full roster or an unaffordable hire, so this copy names
 * both honestly. A coded refusal gets `hireRefusalCodes` instead.
 */
export const hireRefused: ActionCopy = {
  400: "That hire couldn't go through. Your roster may be full or your balance may be short.",
};

function maxAllowedOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('maxAllowed' in error)) return undefined;
  const limit = (error as { maxAllowed: unknown }).maxAllowed;
  return typeof limit === 'number' ? limit : undefined;
}

/** The kinds of staff a player hires from a marketplace. */
export type HireStaffKind = 'rider' | 'trainer' | 'groom';

const rosterFullAdvice: Record<HireStaffKind, string> = {
  rider: 'Dismiss a rider or raise your stable level before hiring another.',
  // The trainer limit follows the player's level (owner ruling 2026-10-28, q245).
  trainer: 'Dismiss a trainer or raise your level before hiring another.',
  groom: 'Release a groom before hiring another.',
};

/**
 * The exact refusal for a coded staff hire 400 (Equoria-dosig): the backend's
 * `rosterCapReached` and `insufficientFunds`. Pass as the third argument of
 * `actionMessageFor` beside `hireRefused`.
 *
 * Pass the refusal itself for grooms: their limit follows the player's level
 * (owner ruling Q-DESK-973), so the copy names the number the server sent.
 */
export function hireRefusalCodes(staff: HireStaffKind, error?: unknown): ActionCodeCopy {
  const limit = staff === 'groom' ? maxAllowedOf(error) : undefined;
  const advice =
    limit === undefined
      ? rosterFullAdvice[staff]
      : `At your level you can have up to ${limit} grooms. You can hire again once you have fewer than ${limit}.`;
  return {
    rosterCapReached: `Your ${staff} roster is full. ${advice}`,
    insufficientFunds: "Your balance doesn't cover this hire.",
  };
}

/**
 * The server's help rules for a message to the team. Writing from Need Help? and from the Compose
 * Message window meet the same rules, so both say these.
 */
export const helpRefusalCodes: ActionCodeCopy = {
  helpOpenConversation:
    'You already have a conversation open with someone on the team. Please wait for their reply before reaching out to someone else.',
  helpDuplicateContent:
    'You have already sent this same message to another member of the team. Please give them time to answer before sending it again.',
  helpCooldown:
    'You wrote to the team a moment ago. Please wait a little while before sending another message.',
};

/**
 * Assigning a groom, rider or trainer, refused without a code this page knows. There is
 * no form here, so never "check the highlighted fields" (Equoria-sriba). Pass as the
 * second argument of `actionMessageFor`, with `assignStaffRefusalCodes(error)` as the third.
 */
export const assignStaffRefused: ActionCopy = {
  400: "That pairing didn't go through. Reload the page and try again.",
  404: 'That horse or staff member is no longer in your stable. Reload the page to see who is.',
  409: 'That horse is no longer yours. Reload the page to see your stable as it is now.',
};

/**
 * The refusal codes of the four staff assign surfaces (groom, rider, trainer, and the
 * horse-page rider picker): a retired horse, 21 and over and not in foal
 * (Equoria-70gu6), and the rest of what the assign endpoints refuse (Equoria-sriba).
 *
 * Pass the refusal itself: a full rider or groom carries the limit the server enforced,
 * so the sentence never names a stale one. The ages mirror the server's
 * (horseAgePolicy.ts, checked by horseAgePolicy.server.test.ts).
 */
export function assignStaffRefusalCodes(error: unknown): ActionCodeCopy {
  const limit = maxAllowedOf(error);
  return {
    horseRetired: `Retired horses (${retirementAgeYears} and over) cannot be given a new groom, rider or trainer.`,
    alreadyOnHorse: 'They are already assigned to this horse.',
    staffRetired: 'They have left your staff. Reload the page to see who you have now.',
    horseTooYoung: `This horse is too young for a rider. Horses are ridden from age ${minActiveAgeYears}.`,
    riderAtCapacity:
      limit === undefined
        ? 'This rider already rides as many horses as they can. Unassign one first.'
        : `This rider already rides ${limit} horses. Unassign one first.`,
    groomAtCapacity:
      limit === undefined
        ? 'This groom already cares for as many horses as they can. Unassign one first.'
        : `This groom already cares for ${limit} horses. Unassign one first.`,
  };
}

/** A trainer's assignment, or the trainer, had already ended (another tab, or retirement). */
export const unassignTrainerRefused: ActionCopy = {
  404: 'They no longer train this horse. Reload the page to see your stable as it is now.',
  409: 'They no longer train this horse. Reload the page to see your stable as it is now.',
};

/**
 * A refused training session. The backend answers cooldown, age and health
 * refusals with a 400, and its own wording is not player copy (Equoria-mr1kq).
 */
export const trainRefused: ActionCopy = {
  400: "That training session couldn't go ahead. The horse may be on cooldown, too young or in poor health.",
};

/**
 * The price moved after the page loaded; nothing was charged and the button now shows
 * the new one (Equoria-6ylxn.1). Shared by every button that sends the price it shows.
 */
export const priceChangedCopy: ActionCodeCopy = {
  priceChanged: 'The price changed. The button shows the new price.',
};

/**
 * The refusal codes the train call answers: a horse with no assigned trainer
 * (owner ruling 2026-10-26, Equoria-r8a6h), a trainer the server could not
 * read just then (503, Equoria-jt69g), and a fee that is no longer the one the
 * button shows (Equoria-6ylxn.3). Pass as the third argument of
 * `actionMessageFor` beside `trainRefused`.
 */
export const trainRefusalCodes: ActionCodeCopy = {
  ...priceChangedCopy,
  trainerRequired: 'Assign a trainer to this horse before training it.',
  trainerUnavailable:
    "We couldn't reach your trainer, so your horse wasn't trained and nothing was charged. Try again in a moment.",
};

/** A refused show entry, ridden or conformation (Equoria-mr1kq). */
export const enterShowRefused: ActionCopy = {
  400: "That horse can't be entered in this show right now.",
  402: "You don't have enough EQ for this entry fee.",
  404: "That show or horse couldn't be found. Reload and try again.",
  409: 'That entry conflicts with the show as it stands now. Reload and try again.',
};

/** A show that takes no entries now, in the server's own words (Equoria-z3xhx). */
export const entryWindowRefusalCodes: ActionCodeCopy = {
  showNotOpenYet: 'This show is not open for entries yet.',
  showUndated: 'This show has no closing date and is not taking entries.',
};

/**
 * The refusal codes of a show entry that say more than the status
 * (Equoria-eb13w, Equoria-3siaj.3). Pass as the third argument beside `enterShowRefused`.
 */
export const enterShowRefusalCodes: ActionCodeCopy = {
  ...entryWindowRefusalCodes,
  showLevelRequired: "That horse isn't at this show's level.",
  prestigeRankRequired: "That horse hasn't reached the Prestige rank this show asks for.",
};

/** A refused equip or unequip of tack or feed (Equoria-mr1kq). */
export const equipRefused: ActionCopy = {
  400: "That item can't be used that way.",
  404: "That item or horse couldn't be found. Reload and try again.",
  409: 'Your stable changed while that was in flight. Reload and try again.',
};

/** Collecting the week's pay: the endpoint's only 400 is pay already taken (Equoria-lvq5w). */
export const claimPayRefused: ActionCopy = {
  400: 'You’ve already collected this week’s pay.',
};

/** Refreshing a staff marketplace: a 400 is the refresh fee the balance can't cover. */
export const refreshRefused: ActionCopy = {
  400: "The marketplace couldn't be refreshed. Your balance may not cover the fee.",
};

/**
 * A refused show hosting (Equoria-oey96.13): the weekly limit, a prize the host
 * cannot cover and a name another show already has are coded refusals; the
 * 400 and 409 copy covers an older answer with no code.
 */
export const createShowRefused: ActionCopy = {
  400: "That show couldn't be hosted. Check the name, discipline, level and entry fee, and that your EQ covers the prize.",
  409: "That show couldn't be hosted. You may have reached this week's limit, or the name is already taken.",
};

export const createShowRefusalCodes: ActionCodeCopy = {
  weeklyShowLimitReached:
    "You've hosted all the shows you can this week. A new week of hosting begins on Monday.",
  insufficientFunds:
    "Your EQ doesn't cover the prize for that entry fee. Lower the entry fee, or hold a show once you have more EQ.",
  showNameTaken: 'Another show already has that name. Give yours a different one.',
};

/**
 * Marketplace and profile refusals (owner ruling 2026-10-28, q161,
 * Equoria-bvddn.40): a failed listing, delisting, purchase, profile save or
 * craft shows its reason next to the button that failed, in plain words —
 * never the server's own message. None of these endpoints sends a refusal
 * code, so the copy is keyed by status and names each refusal that status can
 * mean for that request.
 */
export const listHorseRefused: ActionCopy = {
  400: "That horse couldn't be listed. Set a price from 100 to 9,999,999 EQ, and check it isn't already for sale.",
  404: 'This horse is no longer yours.',
  409: 'That horse changed while you were listing it. It may already be listed or sold.',
};

export const delistHorseRefused: ActionCopy = {
  400: "That horse isn't listed for sale any more.",
  404: 'This horse is no longer yours.',
  409: 'That listing changed. The horse may already be sold or off the Marketplace.',
};

/** A refused change of the price of a horse for sale (Equoria-aqxv4.2). */
export const changeSalePriceRefused: ActionCopy = {
  400: 'Set a price from 100 to 9,999,999 EQ.',
  404: 'This horse is no longer yours to sell.',
  409: 'This horse is no longer for sale. It was sold or taken off sale.',
};

/** A star that could not be set or taken away (Equoria-aqxv4.3). */
export const starHorseRefused: ActionCopy = {
  400: 'This horse is yours already.',
  404: 'That horse could not be found.',
};

/** The seller changed the price (Equoria-b6zb2) or the horse's color (Equoria-li9s4.5) after the page loaded. */
export const buyHorseRefusalCodes: ActionCodeCopy = {
  ...priceChangedCopy,
  colorChanged:
    'This horse has changed color since you opened it, so take another look before you buy.',
  notForSale: 'This horse is no longer for sale. It was sold or taken off sale.',
  alreadyYours: 'This horse is already yours. Nothing more was charged.',
  insufficientFunds: 'You do not have enough EQ to buy this horse.',
};

export const buyHorseRefused: ActionCopy = {
  400: "That horse couldn't be bought. Your EQ may not cover the price, or it's no longer for sale.",
  404: "That horse couldn't be found. It may already have been sold.",
  409: 'That listing changed before your purchase went through. It may already be sold.',
};

export const saveProfileRefused: ActionCopy = {
  400: 'Check your username, stable name and bio, then try again.',
  409: 'That username is already taken. Choose a different one.',
};

export const saveStableNameRefused: ActionCopy = {
  400: 'Use 3 to 40 characters and try again.',
};

/**
 * How a failed profile or stable name save begins (Equoria-erliz). With no answer
 * from the server it may still have kept it, so "was not saved" is not sure
 * (Equoria-b2nbt). A request that never left (`notDone`) is sure.
 */
export function notSavedWords(what: string, error: unknown): string {
  const mayBeSaved = isAnswerLost(error) && !(error as { notDone?: boolean }).notDone;
  return `${what} ${mayBeSaved ? 'may not have been saved' : 'was not saved'}.`;
}

export const craftItemRefused: ActionCopy = {
  400: "You don't have the EQ or materials this recipe needs.",
  403: 'Not yet available at your workshop.',
  404: "That recipe couldn't be found. Reload and try again.",
  409: 'Your inventory changed while you were crafting. Try again.',
};

/** Themed crafts name two refusals (Equoria-hmm14.4). Pass beside `craftItemRefused`. */
export const craftThemedItemRefusalCodes: ActionCodeCopy = {
  stockChanged: 'Your pieces just changed. Here is what you have now.',
  notEnoughPieces: "You don't have enough pieces for this one.",
};

/** Buying materials from the Leathersmith (Equoria-8kwrq.2); each refusal has its own code. */
export const buyMaterialRefusalCodes: ActionCodeCopy = {
  notSoldHere: "The leathersmith isn't selling that right now.",
  invalidQuantity: 'Choose between 1 and 99.',
  stockChanged: 'Your shelf just changed. Here is what you have now.',
  priceChanged: 'The price changed. The button shows the new price.',
  insufficientFunds: 'Not enough EQ for that.',
};

/**
 * Feed, inventory and Settings refusals (Equoria-c1sg6, same ruling as above:
 * q161). These pages toasted the server's message. Some of those messages are
 * already plain words ("Already fed today. Try again tomorrow."), but others on
 * the same status are not ("Unknown feed tier: elite", "packs must be an
 * integer ≥ 1", "Preference 'x' must be a boolean"), and none carries a code
 * to tell them apart, so each status gets one authored line.
 */
export const buyFeedRefused: ActionCopy = {
  400: "That feed couldn't be bought. Your EQ may not cover it.",
  404: "That feed isn't in the shop any more. Reload and try again.",
};

export const feedHorseRefused: ActionCopy = {
  400: "That horse couldn't be fed. It may already have been fed today, or its feed may have run out. Equip or buy more feed and try again.",
  404: "That horse couldn't be found. Reload and try again.",
  409: 'Your feed changed while you were feeding. Try again.',
};

export const unequipItemRefused: ActionCopy = {
  400: "That item isn't on a horse any more.",
  404: "That item couldn't be found. Reload and try again.",
};

export const savePreferenceRefused: ActionCopy = {
  400: "That setting couldn't be saved. Reload Settings and try again.",
};

/** A refused password change (Equoria-c1sg6). */
export const changePasswordRefused: ActionCopy = {
  400: 'Enter your current password and a new one of at least 12 characters.',
};

/**
 * Coded password-change refusals (Equoria-9dtyj). The backend answers a wrong
 * current password with a 400 and this code, never a 401: a 401 made the
 * transport refresh the session and re-send, checking the password twice.
 */
export const changePasswordRefusalCodes: ActionCodeCopy = {
  currentPasswordIncorrect: "Your current password isn't right. Check it and try again.",
};

/** A refused password change; a 401 here is only ever an ended session. */
export function changePasswordMessageFor(error: unknown): string {
  return actionMessageFor(error, changePasswordRefused, changePasswordRefusalCodes);
}

/** What a player can press at a World shop's shelf (Equoria-8o83w.3). */
export type ShelfActionKind = 'buy' | 'list' | 'takeBack';

/** The shelf's own refusals (shelfRules.mjs). `pieceGone` means two things: see each. */
const shelfRefusalCodes: Record<ShelfActionKind, ActionCodeCopy> = {
  buy: {
    pieceGone: "That one just went. The button shows what's left.",
    ownPiece: 'That one is yours.',
    insufficientFunds: 'Not enough EQ for this piece.',
  },
  list: {
    shelfFull: 'You already have 20 of these on the shelf.',
    notTakenHere: "The shop doesn't take this piece.",
    pieceWorn: 'A horse is wearing this. Take it off first.',
    goodGone: "That piece isn't in your inventory any more.",
    priceOutOfRange: 'Name a whole price from 1 to 9,999,999 EQ.',
  },
  takeBack: { pieceGone: "That one isn't on the shelf any more." },
};

/** Without an answer it may have gone through. The shelf has been read again by then. */
const shelfAnswerLost: Record<ShelfActionKind, string> = {
  buy: "No answer came back. If the piece is yours, it's in your inventory. The button shows what's left.",
  list: 'No answer came back. If the piece went on sale, it is on the shelf above.',
  takeBack: 'No answer came back. If the piece is back, it is in your inventory.',
};

/** The words for a buy, listing or take-back that failed. */
export function shelfMessageFor(kind: ShelfActionKind, error: unknown): string {
  const status = statusOf(error) ?? 0;
  if (!codeOf(error) && (status === 0 || status === 408 || status >= 500)) {
    return shelfAnswerLost[kind];
  }
  return actionMessageFor(error, {}, shelfRefusalCodes[kind]);
}
