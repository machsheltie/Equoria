/**
 * Response guard: no JSON response sends the stored care records of a horse: the grooming
 * products used, with their keys and dates (Equoria-ool9i), the day of the last herb and the
 * points an herb added to a pregnancy (Equoria-t4ekc.3). Owner ruling 2026-10-23, players never
 * see code names.
 *
 * They sit on `Horse.tack` and `Horse.pregnancyFeedingsByTier`, and many answers carry those
 * documents: whole horse rows
 * (the ownership middleware loads every column, the feed action returns the row), the
 * overview, and the answer after a decoration comes off. As with the hidden traits, this
 * guard covers them all just before the body is serialised. The reads that show the active
 * products send their authored lines in a field of their own.
 *
 * Mounted once in app.mjs, beside the hidden-trait, genotype and breed-odds guards.
 */
import { withoutStoredCareRecords } from '../modules/economy/index.mjs';

export function storedGroomingProductsResponseGuard(req, res, next) {
  const json = res.json.bind(res);
  res.json = body => json(withoutStoredCareRecords(body));
  next();
}

export default storedGroomingProductsResponseGuard;
