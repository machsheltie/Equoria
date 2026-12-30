/**
 * A star whose answer was lost (Equoria-aqxv4.6): the horse is read again and the star shows
 * what is true. The real hook and API client; only the network is answered here.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import {
  answerSearch,
  asked,
  saleHorse,
} from '@/components/marketplace/__tests__/saleCatalogHarness';
import { server } from '@/test/msw/server';
import { useStarHorse } from '../useHorseShortlist';
import { useSaleCatalog } from '../useMarketplace';

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((client) => client.clear()));

function Star() {
  const { data } = useSaleCatalog({ forSale: true, atStud: true });
  const { onStar, trouble } = useStarHorse();
  const horse = data?.horses[0];
  if (!horse) return null;
  return (
    <>
      <button type="button" onClick={() => onStar(horse, !horse.isShortlisted)}>
        {horse.isShortlisted ? 'Remove' : 'Add'}
      </button>
      <p role="alert">{trouble}</p>
    </>
  );
}

/** The server keeps the star when `isMade`, and its answer never arrives. */
async function openStar(isMade: boolean, isStarred = false) {
  const held = { isStarred, isDown: false, isMade };
  answerSearch(() => ({
    horses: [saleHorse({ name: 'Elegant Beauty', isShortlisted: held.isStarred })],
  }));
  const search = http.get('*/api/v1/marketplace/search', () =>
    held.isDown ? HttpResponse.error() : undefined
  );
  const sent: string[] = [];
  const answer = ({ request }: { request: Request }) => {
    sent.push(request.method);
    if (held.isMade) held.isStarred = request.method === 'PUT';
    return HttpResponse.error();
  };
  server.use(
    search,
    http.put('*/api/v1/marketplace/shortlist/:horseId', answer),
    http.delete('*/api/v1/marketplace/shortlist/:horseId', answer)
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <Star />
    </QueryClientProvider>
  );
  await screen.findByRole('button', { name: isStarred ? 'Remove' : 'Add' });
  return { user: userEvent.setup(), held, sent };
}

describe('a star whose answer was lost', () => {
  it('stays when the server kept it, and says nothing', async () => {
    const { user, sent } = await openStar(true);
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(asked.some((query) => query.get('horseId') === '100003')).toBe(true)
    );
    await waitFor(() => expect(screen.getByRole('alert')).toBeEmptyDOMElement());
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
    expect(sent).toEqual(['PUT']);
  });

  it.each([
    [false, 'Add', 'No answer came back. Elegant Beauty is not on your shortlist.'],
    [true, 'Remove', 'No answer came back. Elegant Beauty is still on your shortlist.'],
  ])('goes back when the server did not get it (starred before: %s)', async (was, name, words) => {
    const { user } = await openStar(false, was);
    await user.click(screen.getByRole('button', { name }));
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });

  it('is not known yet when the horse cannot be read either', async () => {
    const { user, held } = await openStar(true);
    held.isDown = true;
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(
      await screen.findByText(
        'No answer came back, so it is not known yet whether Elegant Beauty is on your shortlist. Press the star again to be sure.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/was not added/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });
});
