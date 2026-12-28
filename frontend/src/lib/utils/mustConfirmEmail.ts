/** The two account fields that decide it, as the server sends them. */
interface EmailCheckFields {
  emailVerified?: boolean;
  emailCheckSkipped?: boolean;
}

/**
 * True while a player must confirm her email before she can play. Only the server can
 * lift this, with exactly `emailCheckSkipped: true` (Equoria-8czo4: the local copy).
 */
export const mustConfirmEmail = (user: EmailCheckFields | null | undefined): boolean =>
  user?.emailVerified === false && user.emailCheckSkipped !== true;
