/**
 * Equoria-ahmau: read a job's expected rhythm from its own cron schedule.
 *
 * The registry (services/jobs/index.mjs) already owns every job's `schedule`;
 * the stale-job alert derives each job's expected interval from that string,
 * so there is no second list to drift and a job cannot be registered without a
 * rhythm (an unreadable schedule throws when the monitor loads the registry).
 *
 * Supported: minute/hour/day-of-week fields made of numbers, lists, ranges and
 * step values, with day-of-month and month left as `*`.
 */

const minuteMs = 60 * 1000;
const hourMs = 60 * minuteMs;
const minutesPerWeek = 7 * 24 * 60;

function expandField(field, min, max, label) {
  const values = new Set();
  for (const part of field.split(',')) {
    const match = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part);
    if (!match) {
      throw new Error(`Unsupported cron ${label} field "${field}"`);
    }
    const [, range, stepText] = match;
    const step = stepText ? Number(stepText) : 1;
    if (step < 1) {
      throw new Error(`Unsupported cron ${label} step in "${field}"`);
    }
    let from = min;
    let to = max;
    if (range !== '*') {
      const [a, b] = range.split('-').map(Number);
      from = a;
      to = b ?? (stepText ? max : a);
    }
    if (from < min || to > max || from > to) {
      throw new Error(`Cron ${label} field "${field}" is out of range`);
    }
    for (let v = from; v <= to; v += step) {
      values.add(v);
    }
  }
  return [...values];
}

/**
 * Longest gap, in ms, between two consecutive fires of a node-cron schedule.
 * The longest gap is the interval a healthy job can legitimately be silent for.
 *
 * @param {string} schedule - five-field cron expression
 * @returns {number}
 */
export function expectedIntervalMs(schedule) {
  const fields = typeof schedule === 'string' ? schedule.trim().split(/\s+/) : [];
  if (fields.length !== 5) {
    throw new Error(`Cron schedule "${schedule}" must have five fields`);
  }
  const [minuteField, hourField, domField, monthField, dowField] = fields;
  if (domField !== '*' || monthField !== '*') {
    throw new Error(`Cron schedule "${schedule}": day-of-month and month must be *`);
  }
  const minutes = expandField(minuteField, 0, 59, 'minute');
  const hours = expandField(hourField, 0, 23, 'hour');
  const days = [...new Set(expandField(dowField, 0, 7, 'day-of-week').map(d => d % 7))];

  const fires = [];
  for (const day of days) {
    for (const hour of hours) {
      for (const minute of minutes) {
        fires.push(day * 24 * 60 + hour * 60 + minute);
      }
    }
  }
  fires.sort((a, b) => a - b);
  let longest = minutesPerWeek; // a single weekly fire repeats after a week
  if (fires.length > 1) {
    longest = fires[0] + minutesPerWeek - fires[fires.length - 1];
    for (let i = 1; i < fires.length; i += 1) {
      longest = Math.max(longest, fires[i] - fires[i - 1]);
    }
  }
  return longest * minuteMs;
}

/**
 * How long a job may stay silent before it counts as overdue: its own interval
 * plus a grace of one hour (or the interval itself when that is shorter).
 *
 * @param {number} intervalMs
 * @returns {number}
 */
export function alertThresholdForIntervalMs(intervalMs) {
  return intervalMs + Math.min(hourMs, intervalMs);
}
