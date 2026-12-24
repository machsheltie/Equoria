/**
 * Response guard: no JSON response sends the stored grooming product record of a horse,
 * its keys and dates (Equoria-ool9i; owner ruling 2026-10-23, players never see code names).
 *
 * The record sits on `Horse.tack`, and many answers carry that document: whole horse rows
 * (the ownership middleware loads every column, the feed action returns the row), the
 * overview, and the answer after a decoration comes off. As with the hidden traits, this
 * guard covers them all just before the body is serialised. The reads that show the active
 * products send their authored lines in a field of their own.
 *
 * Mounted once in app.mjs, beside the hidden-trait, genotype and breed-odds guards.
 */
import { withoutStoredGroomingProducts } from '../modules/economy/index.mjs';

export function storedGroomingProductsResponseGuard(req, res, next) {
  const json = res.json.bind(res);
  res.json = body => json(withoutStoredGroomingProducts(body));
  next();
}

export default storedGroomingProductsResponseGuard;
