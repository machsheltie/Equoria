/**
 * Whether a value is text the database can store: a string with no zero character and no half of
 * an emoji (a lone surrogate). Postgres refuses both, which would answer the player with a 500.
 */
export const isSavableText = value =>
  typeof value === 'string' && !value.includes('\u0000') && value.isWellFormed();
