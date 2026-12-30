/**
 * A star whose answer was lost (Equoria-aqxv4.6): the horse is read again and the star shows
 * what is true. The real hook and API client; only the network is answered here.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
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
  const held = { isStarred, isDown: false, isMade, downStatus: 0 };
  answerSearch(() => ({
    horses: [saleHorse({ name: 'Elegant Beauty', isShortlisted: held.isStarred })],
  }));
  const search = http.get('*/api/v1/marketplace/search', () =>
    held.isDown
      ? held.downStatus
        ? HttpResponse.json({ success: false }, { status: held.downStatus })
        : HttpResponse.error()
      : undefined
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

  const notKnown =
    'No answer came back, so it is not known yet whether Elegant Beauty is on your shortlist. Press the star again to be sure.';
  const presses = [
    ['Add', false],
    ['Remove', true],
  ] as const;

  it.each(presses.flatMap((each) => [429, 500, 404].map((status) => [...each, status] as const)))(
    'is not called refused when only the check was: %s (starred before: %s), %s',
    async (name, was, status) => {
      const { user, held } = await openStar(true, was);
      Object.assign(held, { isDown: true, downStatus: status });
      await user.click(screen.getByRole('button', { name }));
      expect(await screen.findByText(notKnown)).toBeInTheDocument();
      expect(screen.queryByText(/was not (added|removed)/)).not.toBeInTheDocument();
    }
  );

  it.each(presses.flatMap((each) => [true, false].map((isMade) => [...each, isMade] as const)))(
    'is settled by the next read of the catalog: %s (starred before: %s), made: %s',
    async (name, was, isMade) => {
      const { user, held, sent } = await openStar(isMade, was);
      Object.assign(held, { isDown: true, downStatus: 429 });
      await user.click(screen.getByRole('button', { name }));
      await screen.findByText(notKnown);
      held.isDown = false;
      // The player comes back to the tab. The rows are young, and are read all the same.
      act(() => void window.dispatchEvent(new Event('visibilitychange')));
      await waitFor(() => expect(screen.queryByText(notKnown)).not.toBeInTheDocument());
      const isStarredNow = isMade ? !was : was;
      expect(
        screen.getByRole('button', { name: isStarredNow ? 'Remove' : 'Add' })
      ).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(
        isMade
          ? /^$/
          : `No answer came back. Elegant Beauty is ${was ? 'still' : 'not'} on your shortlist.`
      );
      expect(sent).toHaveLength(1);
    }
  );

  it('is settled without a word when the player has starred another horse since', async () => {
    const { user, held } = await openStar(true);
    const { result } = renderHook(() => useStarHorse(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={clients[0]}>{children}</QueryClientProvider>
      ),
    });
    Object.assign(held, { isDown: true, downStatus: 429 });
    act(() => result.current.onStar({ id: 100003, name: 'Elegant Beauty' }, true));
    await waitFor(() => expect(result.current.trouble).toBe(notKnown));
    server.use(
      http.put('*/api/v1/marketplace/shortlist/:horseId', () =>
        HttpResponse.json({ success: false }, { status: 404 })
      )
    );
    act(() => result.current.onStar({ id: 100007, name: 'Wild Haze' }, true));
    await waitFor(() => expect(result.current.trouble).toMatch(/^Wild Haze was not added/));
    held.isDown = false;
    await act(() => clients[0].refetchQueries({ queryKey: ['marketplace', 'search'] }));
    expect(await screen.findByRole('button', { name: 'Remove' })).toBeInTheDocument();
    expect(result.current.trouble).toMatch(/^Wild Haze was not added/);
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(held.isStarred).toBe(false));
  });

  it('is settled by a shortlist that does not name the horse any more', async () => {
    const { user, held } = await openStar(true, true);
    Object.assign(held, { isDown: true, downStatus: 429 });
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await screen.findByText(notKnown);
    const readShortlist = () =>
      act(() =>
        clients[0].fetchQuery({
          queryKey: ['marketplace', 'shortlist', 1],
          queryFn: () => Promise.resolve({ horses: [] }),
          staleTime: 0,
        })
      );
    // The horse itself still cannot be read.
    await readShortlist();
    expect(screen.getByText(notKnown)).toBeInTheDocument();
    held.isDown = false;
    await readShortlist();
    await waitFor(() => expect(screen.getByRole('alert')).toBeEmptyDOMElement());
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
  });
});
