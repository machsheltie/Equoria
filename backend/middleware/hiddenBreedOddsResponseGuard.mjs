/**
 * Response guard: no JSON response sends a breed's genetic profile (its colour,
 * shade, marking and temperament odds, and its stat ranges) to a player
 * (Equoria-9kakx; owner rulings 2026-10-29 q274 and q292).
 *
 * Whole breed rows travel in many responses (every horse read that joins
 * `breed: true`). This guard removes every `breedGeneticProfile` from a JSON
 * body (utils/publicBreedProfileView.mjs) just before it is serialised. The game
 * admin (owner or admin role) is sent the profile without its hidden
 * appearance-tendency means (genetics slice 4, owner q440); moderators and
 * players are never sent a profile.
 *
 * Mounted once in app.mjs, beside the hidden-trait and genotype guards, ahead
 * of every router; it reads req.user when the route answers, after auth ran.
 */
import { withoutBreedOdds, withoutBreedTendencyMeans } from '../utils/publicBreedProfileView.mjs';
import { satisfiesRole } from '../modules/staff/index.mjs';

export function hiddenBreedOddsResponseGuard(req, res, next) {
  const json = res.json.bind(res);
  res.json = body =>
    satisfiesRole(req.user?.role, 'admin')
      ? json(withoutBreedTendencyMeans(body))
      : json(withoutBreedOdds(body));
  next();
}

export default hiddenBreedOddsResponseGuard;
