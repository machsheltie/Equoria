/**
 * A board's reply for a turn, as the server sends it (Equoria-yaagy.1): places 1 to 3 as
 * `champions` on every turn, and the rows from `from`.
 */
interface Ranked {
  rank: number;
}

export const turnReply = (
  rows: Ranked[],
  { from = 4, ...more }: { from?: number; [key: string]: unknown } = {}
) => ({
  success: true,
  data: {
    champions: rows.filter(({ rank }) => rank <= 3),
    from,
    entries: rows.filter(({ rank }) => rank >= from && rank < from + 11),
    totalEntries: rows.length,
    ...more,
  },
});

/** The first place a request asks for. */
export const askedFrom = (request: Request) =>
  Number(new URL(request.url).searchParams.get('from'));
