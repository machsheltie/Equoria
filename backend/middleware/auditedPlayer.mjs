/**
 * The player a request without a sign-in was made for, handed to the audit log on the server
 * only (Equoria-8lbew): a password reset, an emailed code, a mailed link and the like know the
 * player, but nothing sets `req.user` for them.
 *
 * Call it with an id the server itself found, once the request has proven whose it is (password,
 * token, challenge) or has changed the account; never with anything the client sent, and never
 * for a wrong password. It holds the id beside the request, not on it, so nothing that reads,
 * logs or answers the request can show it, and it does no work an answer's timing could tell.
 */

const playerOfRequest = new WeakMap();

export function noteAuditedPlayer(req, userId) {
  if (typeof userId === 'string' && userId) {
    playerOfRequest.set(req, userId);
  }
}

export const auditedPlayerOf = req => playerOfRequest.get(req) ?? null;
