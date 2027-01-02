/**
 * How long a player's message board posts and messages may be, in characters (Equoria-g8g7t).
 * Long like Facebook's: its post and Messenger limits (Equoria-55eo6, Q-DESK-1274). The same
 * numbers are the boxes' maxLength on the page (frontend/src/constants/communityTextLimits.ts).
 */
export const postTitleMaxLength = 200;
export const postMaxLength = 63206;
export const messageSubjectMaxLength = 200;
export const messageMaxLength = 20000;

/**
 * Rows in one page of the stewards' held and reported lists, which send every text whole. An answer
 * over 10,485,760 UTF-16 units of JSON is refused (middleware/responseOptimization.mjs). The widest
 * counted character is a control character (six units in JSON) and a variation selector, which the
 * length check does not count: seven. The widest row is a post of 63,206 x 7 = 442,442, its thread
 * title 200 x 7 = 1,400, a report note 500 x 6 = 3,000 and under 1,000 for the rest: under 448,000.
 * 20 rows are under 8,960,000, which leaves more than 1,500,000 to spare. A reported message is
 * smaller (20,000 x 7).
 */
export const stewardTextPageRows = 20;

/**
 * The most text in one page of a thread's posts, in stored bytes (Equoria-1g867): a page ends
 * before the post that would pass it, and a first post always comes. JSON writes at most six
 * units for a stored byte (a control character), so a page's texts are under 6,000,000 units of
 * the 10,485,760 allowed. The seven-unit character above is four bytes, and the longest post of
 * the widest stored characters 63,206 x 7 = 442,442 bytes, so no post is larger than a page. A
 * hundred posts' other fields, the thread and its horse card are under 100,000.
 */
export const threadPageTextBytes = 1_000_000;

/**
 * The most one page of the staff action log holds, in measured bytes (Equoria-ozxzx): a page ends
 * before the entry that would pass it, and a first entry always comes. An entry is measured as the
 * JSON text PostgreSQL writes for the whole row, which is never fewer bytes than the units sent,
 * so a page is under 8,000,000 units of the 10,485,760 allowed; a single larger entry, which comes
 * alone, is the exception, and no staff tool writes one. The widest entry is an edit, which keeps
 * the old and the new text: the seven-unit character above measures nine bytes (six and three), so
 * 2 x 63,206 x 9 = 1,137,708, and seven of those fit. Fifty edits of the longest posts in plain
 * letters are about 6,400,000: still one page of fifty.
 */
export const staffLogPageBytes = 8_000_000;
