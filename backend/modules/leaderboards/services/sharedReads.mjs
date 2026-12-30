/**
 * Leaderboard reads shared by the players who ask at once (Equoria-yaagy.6).
 *
 * Ranking a whole board holds one of the few database connections. When many players open
 * the same board together, one ranking answers all who are waiting for it, so nobody is
 * refused because the others hold the connections.
 */

import { inOneSnapshot } from './boardService.mjs';

/** The groups still open, by key: `{ members, answer }`. */
const waiting = new Map();

/**
 * Runs `read` once, in one snapshot, for every caller waiting for the same `key`.
 *
 * A group closes once it holds its connection, before its snapshot starts. So whatever was
 * committed before a player asked is in that player's answer; one who asks later joins the
 * next group. When the read fails, it fails for the whole group.
 *
 * @param {string} key - the same key must mean the same `read`.
 * @param {(tx: object, members: any[]) => Promise<any>} read - gets what each caller passed
 *   as `member`; its answer goes to all of them.
 * @param {any} [member]
 * @param {{ client?: object }} [options] a Prisma client
 */
export function readTogether(key, read, member, { client } = {}) {
  const open = waiting.get(key);
  if (open) {
    open.members.push(member);
    return open.answer;
  }
  const group = { members: [member] };
  const close = () => {
    if (waiting.get(key) === group) {
      waiting.delete(key);
    }
  };
  waiting.set(key, group);
  group.answer = inOneSnapshot(tx => {
    close();
    return read(tx, group.members);
  }, client).finally(close); // also when no connection came free
  return group.answer;
}
