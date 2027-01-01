/**
 * Who wears the gold frame on a horse's card (Equoria-3siaj.9). No database and no clock.
 *
 * Stacey's rulings Q-DESK-891 and 1138: until the first Championship has been won, every
 * horse that has won a show wears it; from then on only horses that hold a title, which means
 * a Championship or better (and only a field of five horses and five owners gives one,
 * Q-DESK-767). "The first Championship" is a title whose key names that class: a Prestige
 * Invitational or another titled class won earlier does not change the frame over.
 */

/** A title key is `<eventClass>/<scope>` (horsePrestige.mjs). */
export const championshipTitleKeyPrefix = 'championship/';
