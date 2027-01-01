/**
 * User-safe copy for signing in (Finding 7, Equoria-6p398.7).
 *
 * FRONTEND_ASYNC_STATE_DOCTRINE §4 forbids rendering a raw server error string.
 * The shared `userMessageFor` mapper is the right tool almost everywhere, but
 * its 401 branch answers "Your session expired — log in again", which is true
 * for a protected request and wrong on the login surface: the player has no
 * session yet, and a 401 there means the credentials were refused. These
 * mappers keep the taxonomy discipline (classify by
 * `ApiError.statusCode`, never echo `error.message`) with copy that fits the
 * step the player is actually standing on.
 *
 * They are total, pure functions over `ApiError | null`, mirroring
 * `userMessageFor`'s contract. (The second-factor copy went with
 * authenticator-app sign-in, owner ruling 2026-10-29, q305.)
 */

import { passwordPolicy } from '../constants.js';
import { formatDateTime } from '../formatDate.js';
import type { ApiError } from './types.js';
import { userMessageFor } from './userMessage.js';

/**
 * What the stewards' conduct rules say at the door (Equoria-w47x7). Authored here,
 * never the server's string; a freeze names the day it ends, in game time.
 */
function conductRefusalMessage(error: ApiError): string | null {
  if (error.statusCode !== 403) return null;
  if (error.code === 'accountFrozen') {
    const ends = error.until
      ? formatDateTime(error.until, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          timeZoneName: 'short',
        })
      : null;
    return ends ? `Your account is frozen until ${ends}.` : 'Your account is frozen for now.';
  }
  if (error.code === 'accountBanned') return 'This account has been banned.';
  if (error.code === 'accessBlocked') {
    return 'This connection can no longer be used to sign in or create an account.';
  }
  return null;
}

/** Copy for a refused email/password submission. */
export function credentialsMessage(error: ApiError | null | undefined): string | null {
  if (!error) return null;
  const status = error.statusCode;

  // Network / offline — apiClient normalizes a rejected fetch to statusCode 0.
  if (status === 0) {
    return "Can't reach the stable. Check your connection and try again.";
  }
  const conduct = conductRefusalMessage(error);
  if (conduct) {
    return conduct;
  }
  if (status === 403 && error.code === 'emailNotVerified') {
    return 'Please verify your email address before entering Equoria. Check your inbox for the verification link.';
  }
  if (status === 400) {
    return 'Check your email and password, then try again.';
  }
  // Deliberately does not distinguish "no such account" from "wrong password";
  // the backend already answers both with one generic 401 to avoid an account
  // enumeration oracle (Equoria-gm4fg), and the copy must not undo that.
  if (status === 401) {
    return "That email and password don't match an account.";
  }
  if (status === 429) {
    return 'Too many sign-in attempts. Wait a few minutes, then try again.';
  }
  if (status >= 500) {
    return 'Something went wrong on our end. Try again in a moment.';
  }
  return "That didn't work. Check your details and try again.";
}

/** Copy for a refused emailed code at sign-in. */
export function signInCodeMessage(error: ApiError): string {
  const status = error.statusCode;

  if (status === 0) {
    return "Can't reach the stable. Check your connection and try again.";
  }
  const conduct = conductRefusalMessage(error);
  if (conduct) {
    return conduct;
  }
  // Expired, replaced or out of guesses: nothing typed here can work any more.
  if (error.code === 'loginCodeExpired') {
    return "That code has run out. Go back to sign in and we'll send you a fresh one.";
  }
  if (status === 429) {
    return 'Too many tries. Wait a few minutes, then try again.';
  }
  if (status >= 500) {
    return 'Something went wrong on our end. Try again in a moment.';
  }
  return "That code didn't work. Check your email and try again.";
}

/** Copy for a refused email sign-in code preference change. */
export function emailLoginCodeMessage(
  error: ApiError | null | undefined,
  enabling: boolean
): string | null {
  if (!error) return null;
  const status = error.statusCode;

  if (status === 0) {
    return "Can't reach the stable. Check your connection and try again.";
  }
  if (status === 401) {
    return 'Your session expired. Sign in again, then retry this setting.';
  }
  if (status === 409 && enabling) {
    return 'Verify your email before enabling sign-in codes.';
  }
  if (status === 429) {
    return 'Too many changes at once. Wait a moment, then try again.';
  }
  if (status >= 500) {
    return 'Something went wrong on our end. Try again in a moment.';
  }
  return 'Email sign-in codes could not be updated. Try again.';
}

/**
 * Copy for a refused recovery-address change request (Finding 9,
 * Equoria-6p398.11).
 *
 * `emailChangeService.requestEmailChange` refuses fresh authentication with a
 * coded 400 (Equoria-wkpns; it was a 401, which the transport refreshed and
 * re-sent): currentPasswordIncorrect. A 401 is only ever an ended session.
 *
 * 429 is the throttle on that endpoint: the five-minute resend cooldown (or the
 * sign-in rate limiter). Either is a wait, not a lockout of the account,
 * and the backend's own `retryAfter` seconds are rendered when present so the
 * player is not told to guess.
 */
export function recoveryAddressMessage(error: ApiError | null | undefined): string | null {
  if (!error) return null;
  const status = error.statusCode;

  if (status === 0) {
    return "Can't reach the stable. Check your connection and try again.";
  }
  if (status === 400) {
    if (error.code === 'currentPasswordIncorrect') {
      return "That password wasn't accepted. Enter your current Equoria password and try again.";
    }
    // Also the "already the address on this account" and pending-cap refusals.
    return 'Check the address you entered, then try again. If several changes are already waiting, confirm or let them lapse first.';
  }
  if (status === 401) {
    return 'Your session expired — log in again, then retry the change.';
  }
  if (status === 409) {
    return 'That address already belongs to another stable. Choose a different one.';
  }
  if (status === 429) {
    const seconds = typeof error.retryAfter === 'number' ? error.retryAfter : null;
    if (!seconds || seconds <= 0) {
      return 'Too many attempts. Wait a few minutes, then try again.';
    }
    const minutes = Math.ceil(seconds / 60);
    return `Too many attempts. Wait about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, then try again.`;
  }
  if (status === 502) {
    // The change IS staged; only the letter failed. Saying otherwise would lie.
    return "Your change is waiting, but we couldn't send the letter. Try again in a moment to send a new one.";
  }
  if (status >= 500) {
    return 'Something went wrong on our end. Try again in a moment.';
  }
  return "That didn't work. Check your details and try again.";
}

/**
 * Copy for a refused confirmation link.
 *
 * Every unusable link — unknown, expired, already used, superseded by a newer
 * request, wrong purpose, wrong account — is deliberately the same 400 on the
 * backend so a holder cannot probe other people's pending changes
 * (emailChangeService.INVALID_LINK_MESSAGE). The copy respects that: it names
 * the remedy, not the cause.
 */
export function confirmRecoveryAddressMessage(error: ApiError | null | undefined): string | null {
  if (!error) return null;
  const status = error.statusCode;

  if (status === 0) {
    return "Can't reach the stable. Check your connection and try again.";
  }
  if (status === 400) {
    return 'This link is no longer good. A confirmation link lasts 24 hours, works once, and is replaced whenever a newer change is requested. Ask for a fresh one from your settings.';
  }
  if (status === 409) {
    return 'That address already belongs to another stable, so it cannot become yours. Choose a different one from your settings.';
  }
  if (status === 429) {
    return 'Too many attempts. Wait a few minutes, then open the link again.';
  }
  if (status >= 500) {
    return 'Something went wrong on our end. Try the link again in a moment.';
  }
  return 'This link could not be used. Ask for a fresh one from your settings.';
}

/**
 * Copy for a refused email verification link (Equoria-are38).
 *
 * Unknown, expired and wrong-address links are all one 400. The page sorts an
 * already used link into its own "Already Verified" screen before this is read.
 */
export function verifyLinkMessage(error: ApiError | null | undefined): string {
  const status = error?.statusCode;

  if (status === 0) {
    return "Can't reach the stable. Check your connection and try again.";
  }
  if (status === 429) {
    return 'Too many tries. Wait a few minutes, then open the link again.';
  }
  if (status !== undefined && status >= 500) {
    return 'Something went wrong on our end. Try the link again in a moment.';
  }
  return 'This link is no good or has run out. A verification link lasts 24 hours.';
}

/** Copy for a refused request for another verification email (Equoria-are38). */
export function resendVerificationMessage(error: ApiError): string {
  const status = error.statusCode;

  if (status === 0) {
    return "Can't reach the stable. Check your connection and try again.";
  }
  if (status === 400) {
    // Five verification emails are still live.
    return 'Several emails are already waiting for you. Use the newest one, or try again tomorrow.';
  }
  if (status === 401) {
    return 'Your session expired. Log in again.';
  }
  if (status === 429) {
    return 'Please wait a few minutes before asking for another email.';
  }
  return "We couldn't send the email. Try again in a moment.";
}

/**
 * Copy for a refused password reset (the reset-password page).
 *
 * A 4xx is the backend's authored refusal (an expired or used link, a policy
 * message), so its text is kept. Anything else (a 5xx, a network failure, a
 * 401/429, a response with no usable message) is an unexpected fault whose body
 * may carry internal text, so it takes the shared plain-words copy instead
 * (FRONTEND_ASYNC_STATE_DOCTRINE §4). Never reveals whether an account exists.
 */
export function resetPasswordMessage(error: ApiError | null | undefined): string | null {
  if (!error) return null;
  const status = error.statusCode;
  const authored = status >= 400 && status < 500 && status !== 401 && status !== 429;
  if (authored && typeof error.message === 'string' && error.message.trim() !== '') {
    return error.message;
  }
  return userMessageFor(error).message;
}

export interface RegisterRefusal {
  banner: string;
  field?: 'email' | 'username' | 'password' | 'firstName' | 'lastName' | 'dateOfBirth';
  fieldMessage?: string;
}

/**
 * The field a sign-up 400 is about, and what to say under it. Each key is how the
 * server's validator message for that field begins (authRoutes.mjs).
 */
const registerFieldRefusals: Array<[string, NonNullable<RegisterRefusal['field']>, string]> = [
  ['valid email is required', 'email', 'Enter a valid email address.'],
  [
    'username must be',
    'username',
    'Use 3 to 30 letters, numbers or underscores for your username.',
  ],
  [
    'username can only',
    'username',
    'Use 3 to 30 letters, numbers or underscores for your username.',
  ],
  [
    'password must',
    'password',
    `Use ${passwordPolicy.minLength} to ${passwordPolicy.maxLength} characters, with a lowercase letter, an uppercase letter, a number and a special character (@$!%*?&).`,
  ],
  ['first name must', 'firstName', 'Enter a first name of 1 to 50 characters.'],
  ['last name must', 'lastName', 'Enter a last name of 1 to 50 characters.'],
  [
    'first name has a character',
    'firstName',
    'Your first name has a character that cannot be saved. Type it again without it.',
  ],
  [
    'last name has a character',
    'lastName',
    'Your last name has a character that cannot be saved. Type it again without it.',
  ],
  ['date of birth', 'dateOfBirth', 'Enter your date of birth as a real date.'],
];

/**
 * Copy for a refused sign-up (Equoria-abw20). The server sends no code for most
 * of these, so its text is compared here and never shown.
 */
export function registerRefusal(error: ApiError): RegisterRefusal {
  const status = error.statusCode;
  const words = (error.message ?? '').toLowerCase();

  if (status === 0) {
    return { banner: "Can't reach the stable. Check your connection and try again." };
  }
  const conduct = conductRefusalMessage(error);
  if (conduct) {
    return { banner: conduct };
  }
  if (status === 403 && error.code === 'accountLimitReached') {
    return {
      banner: 'This device already has four Equoria accounts, the most one player may have.',
    };
  }
  if (status === 429) {
    // apiClient says 60 when the server named no wait (Equoria-5p7ks).
    const seconds = error.retryAfter;
    if (typeof seconds === 'number' && seconds > 60) {
      return {
        banner: `Too many tries. Wait about ${Math.ceil(seconds / 60)} minutes, then try again.`,
      };
    }
    return { banner: 'Too many tries. Wait a few minutes, then try again.' };
  }
  if (status >= 500) {
    return { banner: 'Registration failed on our side. Try again in a moment.' };
  }
  if (status === 400 || status === 409) {
    if (/already exists|already in use|taken/.test(words)) {
      const banner =
        'An account with those details already exists. Change the marked field, or sign in.';
      if (words.includes('email')) {
        return {
          banner,
          field: 'email',
          fieldMessage: 'This email address is already registered.',
        };
      }
      if (words.includes('username')) {
        return { banner, field: 'username', fieldMessage: 'This username is already taken.' };
      }
    }
  }
  if (status === 400) {
    // The server's own age gate (COPPA); its wording names the age.
    if (words.startsWith('you must be 13 or older')) {
      return { banner: 'You must be 13 or older to create an account.' };
    }
    const refusal = registerFieldRefusals.find(([start]) => words.startsWith(start));
    if (refusal) {
      const [, field, fieldMessage] = refusal;
      return { banner: 'Check the marked field, then try again.', field, fieldMessage };
    }
  }
  return { banner: 'Check your details, then try again.' };
}
