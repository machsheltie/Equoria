/** The numbers a community request names (Equoria-xyjb2). */

import { maxPostgresInt } from '../../../constants/postgresInt.mjs';

/** An id sent in a body: one whole number. A custom check sees the value itself. */
export const isIdNumber = value => Number.isInteger(value) && value >= 1 && value <= maxPostgresInt;

/** A positive integer id from a path segment, or null. */
export function positiveIdFrom(raw) {
  if (typeof raw !== 'string' || !/^[1-9][0-9]{0,9}$/.test(raw)) {
    return null;
  }
  const id = Number(raw);
  return id <= maxPostgresInt ? id : null;
}
