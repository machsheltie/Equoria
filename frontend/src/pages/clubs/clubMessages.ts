/**
 * What a refusal means for each club action (Equoria-pqor7).
 *
 * The backend answers these business refusals with a bare 4xx; the shared
 * mapper's generic 4xx copy talks about "highlighted fields", which no join,
 * vote or nomination has. Each action names the statuses it can actually get
 * (clubController.mjs) and falls through to the shared copy for the rest.
 * Server messages are never rendered.
 */

import type { ActionCodeCopy, ActionCopy } from '@/lib/http/actionMessage';

export const joinRefused: ActionCopy = {
  409: "You're already a member of this club.",
};

export const nominateRefused: ActionCopy = {
  400: "This election isn't open for nominations.",
  409: "You've already put your name forward in this election.",
};

/** The statement itself was refused; the player's words stay in the box (Equoria-g8g7t). */
export const nominateRefusedByCode: ActionCodeCopy = {
  textNotAccepted: 'That statement could not be used. Change it and try again.',
};

export const voteRefused: ActionCopy = {
  400: "Voting isn't open, or that candidate is no longer on the ballot.",
  409: "You've already voted in this election.",
};

/** Where a president's name would stand, in a club that has none yet (Equoria-nsgsk). */
export const noPresidentYet = 'No president yet. A vote opens on the 1st of each month.';
