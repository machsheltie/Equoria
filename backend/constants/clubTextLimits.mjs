/**
 * How long a club's own texts may be, in characters. The Steward's Office club form checks a new
 * club against these, and the club routes a member's; the same numbers are the boxes' maxLength on
 * the page (frontend/src/constants/clubTextLimits.ts).
 */
export const clubNameMaxLength = 100;
export const clubCategoryMaxLength = 50;
export const clubDescriptionMaxLength = 500;
/** What a member says when standing for president; it may be empty. */
export const clubStatementMaxLength = 500;

/** The two kinds of club (ClubType in the schema). */
export const clubTypes = Object.freeze(['discipline', 'breed']);
