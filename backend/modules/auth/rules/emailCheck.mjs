/**
 * Equoria-8czo4 (owner ruling 2026-12-28): the copy of the game on the owner's
 * laptop does not ask for a confirmed email, because that server never sends mail.
 *
 * True only when this server's own NODE_ENV is exactly 'development' at the moment
 * of the request. Missing, empty and unknown values keep the check: never read this
 * through config.mjs or server.mjs, which turn a missing value into 'development',
 * and never take it from anything a client sends.
 */
export const emailCheckSkipped = () => process.env.NODE_ENV === 'development';

/** What a signed-in player's own account answer adds; nothing wherever the check is on. */
export const emailCheckAnswer = () => (emailCheckSkipped() ? { emailCheckSkipped: true } : {});
