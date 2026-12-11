/**
 * Weekly task fixtures for real-DB suites (Equoria-m1wpx).
 *
 * A suite makes one theme (its own month marker), then sets under it, and removes
 * everything it made, children first: claims, owed rewards, progress, completions, tasks, sets, theme pieces, theme. The
 * progress rows of every player under the suite's sets are removed too, so a fixture
 * player who acted while the suite's set existed can still be deleted afterwards
 * (WeeklyTaskProgress.user is Restrict).
 */
import { weeklyTaskCatalog, weeklyBaselineRule } from '../../modules/events/index.mjs';

/**
 * @param {object} prisma
 * @param {{ weekKey: string, themeId: number, entries: Array<[string, number]>, unlockCount: number,
 *   rewardItemId?: string, claimClosesAt?: Date }} spec
 *   entries: [kind, target] in list order.
 */
export async function makeWeeklySet(
  prisma,
  {
    weekKey,
    themeId,
    entries,
    unlockCount,
    rewardItemId = 'testFixtureItem',
    claimClosesAt = new Date('2099-12-31T00:00:00Z'),
  },
) {
  return prisma.weeklyTaskSet.create({
    data: {
      weekKey,
      themeId,
      unlockCount,
      baselineRule: weeklyBaselineRule,
      rewardItemId,
      claimClosesAt,
      poolVersion: 'testFixture',
      tasks: {
        create: entries.map(([kind, target], index) => ({
          position: index + 1,
          kind,
          target,
          taskClass: weeklyTaskCatalog[kind].taskClass,
        })),
      },
    },
  });
}

/** Remove the sets (by id) and the theme (by its month marker) a suite made. */
export async function removeWeeklyFixtures(prisma, { setIds, themeMonthKey }) {
  const sets = { setId: { in: setIds } };
  await prisma.weeklyRewardClaim.deleteMany({ where: sets });
  await prisma.weeklyRewardOwed.deleteMany({ where: sets });
  await prisma.weeklyTaskProgress.deleteMany({ where: { task: sets } });
  await prisma.weeklyTaskCompletion.deleteMany({ where: sets });
  await prisma.weeklyTask.deleteMany({ where: sets });
  await prisma.weeklyTaskSet.deleteMany({ where: { id: { in: setIds } } });
  await prisma.seasonalThemeItem.deleteMany({ where: { theme: { monthKey: themeMonthKey } } });
  await prisma.seasonalTheme.deleteMany({ where: { monthKey: themeMonthKey } });
}

/** Clear a theme and its sets left by an interrupted earlier run of the same suite. */
export async function removeLeftoverWeeklyFixtures(prisma, themeMonthKey) {
  const old = await prisma.seasonalTheme.findUnique({ where: { monthKey: themeMonthKey } });
  if (!old) {
    return;
  }
  const oldSets = await prisma.weeklyTaskSet.findMany({
    where: { themeId: old.id },
    select: { id: true },
  });
  await removeWeeklyFixtures(prisma, { setIds: oldSets.map(set => set.id), themeMonthKey });
}
