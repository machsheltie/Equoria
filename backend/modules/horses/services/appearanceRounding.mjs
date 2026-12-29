/**
 * Rounding for values that go into a stored appearance record.
 *
 * Math.round gives -0 for a tiny negative value, and the database stores -0 as
 * 0, so the record in memory would not equal the stored one (Equoria-afek8).
 * Adding 0 turns -0 into 0 and changes no other value.
 */

export const roundWhole = value => Math.round(value) + 0;

export const round3 = value => Math.round(value * 1000) / 1000 + 0;

export const round4 = value => Math.round(value * 10000) / 10000 + 0;
