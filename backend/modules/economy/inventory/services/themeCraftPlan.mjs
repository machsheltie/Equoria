/**
 * The crafts of a month's theme (Equoria-4m2ca.4). Owner ruling Q-DESK-587: seasonal crafts are
 * dated News announcements (a week before, on the day, and when they close) with no game rules.
 * A craft is a name, the Head Admin's details and a first and last Eastern day ('YYYY-MM-DD').
 *
 * A save sends the whole list and the rows are changed in place, by id: the News keys carry the
 * id, so a craft must keep it. Days are judged only when they are new or changed, so a craft that
 * is running never blocks a later save. A craft News has announced keeps its days and stays; only
 * its name and details change.
 */
import { isSavableText } from '../../../../constants/savableText.mjs';
import {
  themeCraftDetailsMaxLength,
  themeCraftNameMaxLength,
} from '../../../../constants/staffTextLimits.mjs';

export const maxThemeCrafts = 20;
/** Three months. It only guards a last day typed in the wrong year, which News would lock. */
export const maxCraftDays = 92;

const msPerDay = 86_400_000;
const maxId = 2_147_483_647;

/** A calendar day as its game day index, or null when it is not on the calendar. */
export function craftDayIndex(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return null;
  }
  const at = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== day ? null : at / msPerDay;
}

/**
 * The News keys of a craft's three posts. They carry the day they announce, so a day that moved
 * before anything was posted about it is announced as it now stands.
 */
export const craftNewsKeys = ({ id, startsOn, endsOn }) => ({
  soon: `seasonalCraft:soon:${id}:${startsOn}`,
  start: `seasonalCraft:start:${id}:${startsOn}`,
  end: `seasonalCraft:end:${id}:${endsOn}`,
});

/**
 * The crafts News has posted about: coming up, started or finished. Reads News's own rows by exact
 * key.
 */
export async function announcedCraftIds(db, crafts) {
  if (crafts.length === 0) {
    return new Set();
  }
  const keys = crafts.flatMap(craft => Object.values(craftNewsKeys(craft)));
  const posted = await db.newsItem.findMany({
    where: { sourceKey: { in: keys } },
    select: { sourceKey: true },
  });
  const said = new Set(posted.map(item => item.sourceKey));
  return new Set(
    crafts
      .filter(craft => Object.values(craftNewsKeys(craft)).some(key => said.has(key)))
      .map(craft => craft.id),
  );
}

export function describeCrafts(theme) {
  return theme.crafts
    .map(({ id, name, details, startsOn, endsOn }) => ({ id, name, details, startsOn, endsOn }))
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.id - b.id);
}

const isText = (value, maxLength) =>
  isSavableText(value) && value.trim() !== '' && value.trim().length <= maxLength;

const problem = (status, code, message) => ({ status, code, message });

/** Why a list cannot be read at all, or null (an omitted list is not a change). */
export function craftListProblem(crafts) {
  if (crafts === undefined) {
    return null;
  }
  const listProblem = problem(
    400,
    'themeCrafts',
    `Crafts are a list of up to ${maxThemeCrafts} crafts, each listed once.`,
  );
  if (!Array.isArray(crafts) || crafts.length > maxThemeCrafts) {
    return listProblem;
  }
  const ids = new Set();
  for (const craft of crafts) {
    if (craft === null || typeof craft !== 'object' || Array.isArray(craft)) {
      return listProblem;
    }
    const { id } = craft;
    if (id !== undefined) {
      if (!Number.isInteger(id) || id < 1 || id > maxId || ids.has(id)) {
        return listProblem;
      }
      ids.add(id);
    }
    if (!isText(craft.name, themeCraftNameMaxLength)) {
      return problem(
        400,
        'craftName',
        `Each craft needs a name of up to ${themeCraftNameMaxLength} characters.`,
      );
    }
    if (!isText(craft.details, themeCraftDetailsMaxLength)) {
      return problem(
        400,
        'craftDetails',
        `Each craft needs details of up to ${themeCraftDetailsMaxLength} characters.`,
      );
    }
  }
  return null;
}

/** Why a new or changed craft's days are refused, or null. */
function daysProblem({ startsOn, endsOn }, { startChanged, endChanged, monthKey, today }) {
  const first = craftDayIndex(startsOn);
  const last = craftDayIndex(endsOn);
  if (first === null || last === null) {
    return problem(
      422,
      'craftDay',
      'Each craft needs a first and last day that are on the calendar.',
    );
  }
  if (startChanged && !startsOn.startsWith(`${monthKey}-`)) {
    return problem(422, 'craftMonth', 'A craft starts in its theme’s month.');
  }
  if (startChanged && first < today) {
    return problem(422, 'craftPast', 'A craft cannot start on a day that has passed.');
  }
  if (last < first) {
    return problem(422, 'craftOrder', 'A craft’s last day cannot be before its first.');
  }
  // News would have only "has finished" left to say of it (Equoria-4m2ca.14). Today may still end.
  if (endChanged && last < today) {
    return problem(422, 'craftPast', 'A craft’s last day cannot be a day that has passed.');
  }
  if (last - first + 1 > maxCraftDays) {
    return problem(
      422,
      'craftTooLong',
      'Check the last day: a craft can run for up to three months.',
    );
  }
  return null;
}

const announcedProblem = problem(
  409,
  'craftAnnounced',
  'News has already announced this craft, so its dates are fixed and it cannot be removed. ' +
    'You can still change its name and details.',
);

/**
 * What a save does to the stored crafts: `{ removed, updated, added }`, or `{ problem }` when it
 * is refused. An omitted list changes nothing. `today` is the game day index of the save.
 * The list must have passed craftListProblem.
 */
export function craftChanges({ stored, wanted, announced, monthKey, today }) {
  const changes = { removed: [], updated: [], added: [] };
  if (wanted === undefined) {
    return changes;
  }
  const storedById = new Map(stored.map(craft => [craft.id, craft]));
  for (const { id, name, details, startsOn, endsOn } of wanted) {
    const before = id === undefined ? null : storedById.get(id);
    if (before === undefined) {
      return {
        problem: problem(
          409,
          'craftUnknown',
          'One of those crafts is no longer part of this month’s theme.',
        ),
      };
    }
    const data = { name: name.trim(), details: details.trim(), startsOn, endsOn };
    // A new craft is judged even when it names no day at all.
    const startChanged = !before || before.startsOn !== startsOn;
    const endChanged = !before || before.endsOn !== endsOn;
    if (startChanged || endChanged) {
      if (before && announced.has(before.id)) {
        return { problem: announcedProblem };
      }
      const refused = daysProblem(data, { startChanged, endChanged, monthKey, today });
      if (refused) {
        return { problem: refused };
      }
    }
    if (!before) {
      changes.added.push(data);
    } else if (Object.entries(data).some(([field, value]) => before[field] !== value)) {
      changes.updated.push({ id, data });
    }
  }
  const kept = new Set(wanted.map(craft => craft.id));
  changes.removed = stored.filter(craft => !kept.has(craft.id)).map(craft => craft.id);
  if (changes.removed.some(id => announced.has(id))) {
    return { problem: announcedProblem };
  }
  return changes;
}

/** Write the changes inside the save's transaction, which holds the theme lock. */
export async function writeCraftChangesTx(tx, themeId, { removed, updated, added }) {
  if (removed.length > 0) {
    await tx.seasonalCraft.deleteMany({ where: { themeId, id: { in: removed } } });
  }
  for (const { id, data } of updated) {
    await tx.seasonalCraft.update({ where: { id }, data });
  }
  if (added.length > 0) {
    await tx.seasonalCraft.createMany({ data: added.map(data => ({ ...data, themeId })) });
  }
}
