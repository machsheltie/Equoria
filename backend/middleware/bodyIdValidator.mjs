/**
 * Shared express-validator rule for a positive Postgres Int ID in a JSON request body
 * (Equoria-rmmu4).
 *
 * Follows the competitionRoutes POST /enter pattern:
 *   - Refuses arrays (`[5]`, `["5"]`): express-validator's `isInt()` validates each element
 *     and `toInt()` maps over the array, letting a list reach Prisma and answer 500.
 *   - Caps at `maxPostgresInt` (2147483647) so out-of-range integers answer 400 before DB.
 *   - Coerces numeric strings (`"5"`) via `.toInt()` so `"5"` behaves identically to `5`.
 */

import { body } from 'express-validator';
import { maxPostgresInt } from '../constants/postgresInt.mjs';

/**
 * Validate a positive Postgres Int4 ID field in `req.body`.
 *
 * @param {string} field - JSON body property name
 * @param {string} [message] - Plain validation error message
 * @param {{ optional?: boolean }} [options]
 */
export function bodyPositiveInt(
  field,
  message = `${field} must be a positive integer`,
  { optional = false } = {},
) {
  let chain = body(field);
  if (optional) {
    chain = chain.optional();
  }
  return chain
    .not()
    .isArray()
    .withMessage(message)
    .bail()
    .isInt({ min: 1, max: maxPostgresInt })
    .withMessage(message)
    .toInt();
}
