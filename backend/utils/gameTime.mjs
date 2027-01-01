/**
 * gameTime.mjs — the game clock.
 *
 * Owner ruling (Stacey, repeated 2026-10-09): everything in Equoria runs on
 * the owner's time zone, US Eastern, following daylight saving like a wall
 * clock (America/New_York: EDT in summer, EST in winter). Every scheduled job,
 * every "today", every "this week" and every day count is an Eastern calendar
 * day. Timestamps are still STORED as instants (UTC in the database); only the
 * calendar they are read on is Eastern.
 *
 * Day counts use the Eastern calendar date, never a millisecond delta, so a
 * 23- or 25-hour daylight-saving day is still exactly one game day.
 *
 * Built on Intl (full ICU ships with Node >= 22); no dependency.
 */

export const gameTimeZone = 'America/New_York';

const msPerDay = 86_400_000;
const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: gameTimeZone,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  weekday: 'short',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
  hourCycle: 'h23',
});

/**
 * The Eastern wall-clock reading of an instant.
 * @param {Date|string|number} date
 * @returns {{year:number, month:number, day:number, weekday:number, hour:number, minute:number, second:number}}
 *   month is 1-12; weekday is 0 (Sunday) - 6 (Saturday).
 */
export function gameDateParts(date) {
  const parts = {};
  for (const { type, value } of partsFormatter.formatToParts(new Date(date))) {
    parts[type] = value;
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    weekday: WEEKDAYS[parts.weekday],
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
}

/**
 * Whole-day index of the instant's Eastern calendar date. Subtracting two
 * indexes gives the number of game days between them.
 * @param {Date|string|number} date
 * @returns {number}
 */
export function gameDayIndex(date) {
  const { year, month, day } = gameDateParts(date);
  return Date.UTC(year, month - 1, day) / msPerDay;
}

/**
 * The Eastern calendar date as 'YYYY-MM-DD'.
 * @param {Date|string|number} date
 * @returns {string}
 */
export function gameDateKey(date) {
  return new Date(gameDayIndex(date) * msPerDay).toISOString().slice(0, 10);
}

/*
 * DATE-ONLY COLUMNS (Horse.dateOfBirth, lastBredDate, lastVettedDate are
 * `@db.Date`). Postgres keeps only a calendar date and Prisma returns it as
 * UTC midnight of that date. Such a value already IS a calendar date: read it
 * with calendarDateDayIndex (never re-read it on the Eastern clock, which would
 * put it on the evening before), and write it with gameCalendarDate so the
 * stored date is the Eastern date, not the UTC date of the moment.
 */

/**
 * Day index of a date-only value (as Prisma returns a `@db.Date` column),
 * comparable with gameDayIndex.
 * @param {Date|string|number} value
 * @returns {number}
 */
export function calendarDateDayIndex(value) {
  const d = new Date(value);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / msPerDay;
}

/**
 * The value to store in a `@db.Date` column: the Eastern calendar date of
 * `instant`, moved by `offsetDays` whole game days (e.g. -21 for "born 21 days
 * ago"), as UTC midnight of that date.
 * @param {Date|string|number} [instant=new Date()]
 * @param {number} [offsetDays=0]
 * @returns {Date}
 */
export function gameCalendarDate(instant = new Date(), offsetDays = 0) {
  return new Date((gameDayIndex(instant) + offsetDays) * msPerDay);
}

/** Eastern offset from UTC at an instant, in ms (e.g. -4h during EDT). */
function easternOffsetMs(instantMs) {
  const p = gameDateParts(instantMs);
  return (
    Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) -
    Math.floor(instantMs / 1000) * 1000
  );
}

/**
 * The instant of 00:00 Eastern that begins game day `index`.
 * (Daylight saving changes at 02:00, so midnight always exists exactly once.)
 * @param {number} index - a gameDayIndex value
 * @returns {Date}
 */
export function startOfGameDayIndex(index) {
  const wallMidnightAsUtc = index * msPerDay;
  const guess = wallMidnightAsUtc - easternOffsetMs(wallMidnightAsUtc);
  return new Date(wallMidnightAsUtc - easternOffsetMs(guess));
}

/**
 * The instant of 00:00 Eastern on the instant's game day.
 * @param {Date|string|number} date
 * @returns {Date}
 */
export function startOfGameDay(date) {
  return startOfGameDayIndex(gameDayIndex(date));
}

/**
 * The half-open interval [start, end) of the instant's game day, for
 * "already happened today?" queries.
 * @param {Date|string|number} [date=new Date()]
 * @returns {{start: Date, end: Date}}
 */
export function gameDayBounds(date = new Date()) {
  const index = gameDayIndex(date);
  return { start: startOfGameDayIndex(index), end: startOfGameDayIndex(index + 1) };
}

/**
 * The instant of 00:00 Eastern on the most recent `weekStartDay` at or before
 * the instant's game day.
 * @param {Date|string|number} date
 * @param {number} weekStartDay - 0 (Sunday) - 6 (Saturday)
 * @returns {Date}
 */
export function startOfGameWeek(date, weekStartDay) {
  const back = (gameDateParts(date).weekday - weekStartDay + 7) % 7;
  return startOfGameDayIndex(gameDayIndex(date) - back);
}

/**
 * The instant `days` Eastern calendar days after `date` at the same Eastern
 * wall-clock time (to the second), so a 23- or 25-hour daylight-saving day is
 * still exactly one game day. A wall time that does not exist on the target day
 * (02:xx on the spring-forward day) lands an hour later.
 * Equoria-bvddn.22: a club election run-off lasts one game day.
 * @param {Date|string|number} date
 * @param {number} days
 * @returns {Date}
 */
export function sameGameClockDaysLater(date, days) {
  const { hour, minute, second } = gameDateParts(date);
  const wallMs = ((hour * 60 + minute) * 60 + second) * 1000;
  const subSecondMs = new Date(date).getTime() % 1000;
  const targetIndex = gameDayIndex(date) + days;
  const guess = startOfGameDayIndex(targetIndex).getTime() + wallMs;
  // Where the guess actually landed on the Eastern clock, measured from the
  // target day's midnight (it can spill into the next day near midnight).
  const landed = gameDateParts(guess);
  const landedMs =
    (gameDayIndex(guess) - targetIndex) * 24 * 3_600_000 +
    ((landed.hour * 60 + landed.minute) * 60 + landed.second) * 1000;
  const corrected = guess - (landedMs - wallMs);
  // A skipped time does not survive the correction: it reads an hour early. The
  // uncorrected guess is then the instant an hour later (Equoria-xeu46).
  const skipped = gameDateParts(corrected).hour !== hour;
  return new Date((skipped ? guess : corrected) + subSecondMs);
}

/**
 * The Eastern game month of an instant as 'YYYY-MM'. The codebase had no game
 * month before the leaderboard redesign (Equoria-y3nia): a game month is the
 * Eastern calendar month, so it rolls over at 00:00 Eastern on the 1st.
 * @param {Date|string|number} [date=new Date()]
 * @returns {string}
 */
export function gameMonthKey(date = new Date()) {
  const { year, month } = gameDateParts(date);
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * The instant of 00:00 Eastern on the 1st of the instant's game month.
 * @param {Date|string|number} [date=new Date()]
 * @returns {Date}
 */
export function startOfGameMonth(date = new Date()) {
  const { year, month } = gameDateParts(date);
  return startOfGameDayIndex(Date.UTC(year, month - 1, 1) / 86_400_000);
}

/*
 * GAME QUARTERS (Equoria-0q8zk, the quarterly Prestige awards): January to March, April to June,
 * July to September and October to December, each from 00:00 Eastern. The quarter before `key`
 * is gameQuarterKey(start - 1) and the one after it gameQuarterKey(end).
 */

const quarterMonths = [
  'January to March',
  'April to June',
  'July to September',
  'October to December',
];

function readQuarterKey(key) {
  const match = /^(\d{4})-Q([1-4])$/.exec(key);
  if (!match) {
    throw new RangeError(`Not a game quarter such as '2027-Q2': ${key}`);
  }
  return { year: Number(match[1]), quarter: Number(match[2]) };
}

/**
 * The Eastern game quarter of an instant, as 'YYYY-Qn'.
 * @param {Date|string|number} date
 * @returns {string}
 */
export function gameQuarterKey(date) {
  const { year, month } = gameDateParts(date);
  return `${year}-Q${Math.ceil(month / 3)}`;
}

/**
 * The half-open interval [start, end) of a game quarter.
 * @param {string} key - as gameQuarterKey gives it
 * @returns {{start: Date, end: Date}}
 */
export function gameQuarterBounds(key) {
  const { year, quarter } = readQuarterKey(key);
  // Date.UTC carries month 12 into the next year.
  const startOfMonth = month => startOfGameDayIndex(Date.UTC(year, month, 1) / msPerDay);
  return { start: startOfMonth((quarter - 1) * 3), end: startOfMonth(quarter * 3) };
}

/**
 * The quarter in words, "April to June 2027": the only form players see.
 * @param {string} key - as gameQuarterKey gives it
 * @returns {string}
 */
export function gameQuarterMonths(key) {
  const { year, quarter } = readQuarterKey(key);
  return `${quarterMonths[quarter - 1]} ${year}`;
}

/**
 * The instant of 00:00 Eastern on the same day of the month, `months` months after the Eastern
 * date of `date`, or on the last day of a shorter month. For a run of months always count from the
 * first date, never from the last answer: January 31 reaches March 31, not March 28.
 * Equoria-hoawb.1: when a Premium membership ends, and its token days.
 * @param {Date|string|number} date
 * @param {number} months - a whole number, 1 or more
 * @returns {Date}
 */
export function gameMonthsLater(date, months) {
  if (!Number.isInteger(months) || months < 1) {
    throw new RangeError('gameMonthsLater needs a whole number of months, 1 or more.');
  }
  const { year, month, day } = gameDateParts(date);
  // `month` is 1-12 and Date.UTC counts from 0, so this is day 0 of the month after the target.
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return startOfGameDayIndex(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)) / msPerDay);
}
