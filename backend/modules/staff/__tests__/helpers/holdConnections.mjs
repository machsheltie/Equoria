import prisma from '../../../../../packages/database/prismaClient.mjs';

/** Hold `count` of the app's own pooled connections, as jobs and requests do. */
export function holdConnections(count) {
  let open;
  const gate = new Promise(resolve => {
    open = resolve;
  });
  const entered = [];
  const held = Array.from({ length: count }, () => {
    let enter;
    entered.push(
      new Promise(resolve => {
        enter = resolve;
      }),
    );
    return prisma.$transaction(
      async tx => {
        await tx.$queryRaw`SELECT 1`;
        enter();
        await gate;
      },
      { maxWait: 40_000, timeout: 60_000 },
    );
  });
  const ended = Promise.all(held);
  return {
    ready: Promise.race([Promise.all(entered), ended]),
    async release() {
      open();
      await ended;
    },
  };
}
