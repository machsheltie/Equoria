/**
 * The three ways a player's session opens (Equoria-7gsqq, Equoria-jqoh6): a
 * password alone, a password followed by an emailed code, or a sign-up. Each
 * decides and creates the session under one lock on the User row (startSession),
 * so a password reset, an email change, a ban or a setting change either commits
 * first and is obeyed, or waits and then ends the session it finds.
 *
 * LOCK ORDER: the User row, and that of the player whose session this browser
 * held, in id order (startSession); then code rows, then refresh tokens, as every
 * path that revokes them. Hashing, email and the login sighting stay outside the lock.
 */

import { startSession } from '../../../utils/sessionFamilies.mjs';
import { assertMaySignInTx, isStaffRole } from '../../staff/index.mjs';
import {
  consumePlayerLoginCodeTx,
  invalidCredentials,
  isStillProven,
  lockSignInAccountTx,
  requestPlayerLoginCode,
} from './playerLoginCodeService.mjs';

/** The locked account asks for an emailed code, so a password opens nothing. */
class LoginCodeRequired extends Error {}

const presented = req => ({ presentedRefreshToken: req.cookies?.refreshToken });

/**
 * Finish a login whose password was just checked against `proven`: open the
 * session, or email a code when the player's setting asks for one. Staff never
 * use the player setting; they check in at the Steward's Office instead.
 * @param {{ id: string, email: string, password: string }} proven
 * @returns {Promise<{ session: object } | { challengeToken: string }>}
 */
export async function finishPasswordSignIn(req, res, proven) {
  try {
    const session = await startSession(
      proven.id,
      async tx => {
        const account = await lockSignInAccountTx(tx, proven.id);
        if (!isStillProven(account, proven)) {
          throw invalidCredentials();
        }
        await assertMaySignInTx(tx, req, res, account.id);
        if (account.emailLoginCodeEnabled === true && !isStaffRole(account.role)) {
          throw new LoginCodeRequired();
        }
        return account;
      },
      presented(req),
    );
    return { session };
  } catch (error) {
    if (!(error instanceof LoginCodeRequired)) {
      throw error;
    }
  }
  return requestPlayerLoginCode(proven);
}

/**
 * Finish a sign-in whose emailed code was just checked: consume the code and
 * open the session together, or neither.
 * @param {{ userId: string, codeId: number }} proof from checkPlayerLoginCode
 */
export function finishCodeSignIn(req, res, proof) {
  return startSession(
    proof.userId,
    async tx => {
      await assertMaySignInTx(tx, req, res, proof.userId);
      return consumePlayerLoginCodeTx(tx, proof);
    },
    presented(req),
  );
}

/**
 * Finish a sign-up whose account was just created: open its first session, in
 * place of any this browser held. The role comes from the locked row.
 * @param {string} userId
 */
export function finishSignUp(req, res, userId) {
  return startSession(
    userId,
    async tx => {
      await assertMaySignInTx(tx, req, res, userId);
      return tx.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
    },
    presented(req),
  );
}
