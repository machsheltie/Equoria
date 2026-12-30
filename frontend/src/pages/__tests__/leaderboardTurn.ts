/**
 * A board's reply for a turn, as the server sends it (Equoria-yaagy.1): places 1 to 3 as
 * `champions` on every turn, and the rows from `from`.
 */
import { screen, within } from '@testing-library/react';

interface Ranked {
  rank: number;
}

export const turnReply = <Row extends Ranked>(
  rows: Row[],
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

/** The three plinths of the winners' stand, first place first, once the board is known. */
export const winners = async () =>
  within(await screen.findByRole('list', { name: 'The first three' })).getAllByRole('listitem');

/** The lines of the board, from place 4 down, without the column names. */
export const boardRows = async () =>
  within(await screen.findByRole('table'))
    .getAllByRole('row')
    .slice(1);
