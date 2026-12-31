/**
 * The id of the newest succeeded action of one capability on one target, or null. An entry is never
 * changed or removed, so a caller that holds the target's lock can use the id to tell whether
 * anything was done since a page was read.
 * @param {object} client - Prisma client or transaction client
 * @param {{ capability: string, targetType: string, targetId: string }} what
 * @returns {Promise<number|null>}
 */
export async function latestStaffActionId(client, { capability, targetType, targetId }) {
  const newest = await client.staffActionLog.findFirst({
    where: { targetType, targetId, capability, outcome: 'succeeded' },
    orderBy: { id: 'desc' },
    select: { id: true },
  });
  return newest?.id ?? null;
}
