/**
 * The three Premium levels (Equoria-hoawb.1; owner rulings Q-DESK-980 A and Q-DESK-1045 A), keyed
 * by `PremiumMembership.level`. The only place these numbers are written. What a player without
 * Premium gets stays with the features themselves.
 */

export const premiumLevels = Object.freeze({
  1: Object.freeze({ name: 'Lantern', weeklyShows: 15, monthlyTokens: 2, weeklyPay: 10_000 }),
  2: Object.freeze({ name: 'Moonlight', weeklyShows: 20, monthlyTokens: 4, weeklyPay: 10_000 }),
  3: Object.freeze({ name: 'Starlight', weeklyShows: 25, monthlyTokens: 6, weeklyPay: 10_000 }),
});
