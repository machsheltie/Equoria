/**
 * A purchase whose horse left the ring before the answer came: another row was chosen, or the
 * phone's window was shut (Equoria-aqxv4.6).
 */
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { useLeftPurchase } from '@/hooks/api/useLeftPurchase';
import { useSaleCatalog } from '@/hooks/api/useMarketplace';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { RingPanel } from '../RingPanel';
import { answerSearch, asked, saleHorse } from './saleCatalogHarness';

const clients: QueryClient[] = [];
afterEach(() => clients.splice(0).forEach((client) => client.clear()));

const beauty = saleHorse({ name: 'Elegant Beauty' });
const lullaby = saleHorse({ id: 100005, name: 'Ivory Lullaby' });

/** The player can go away from the catalog and come back to it. */
function Game() {
  const [isAway, setIsAway] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsAway((was) => !was)}>
        {isAway ? 'Come back' : 'Go away'}
      </button>
      {!isAway && <Page />}
    </>
  );
}

function Page() {
  const { data } = useSaleCatalog({ forSale: true, atStud: true });
  const [chosenId, setChosenId] = useState<number | undefined>(beauty.id);
  const [bought, setBought] = useState<string[]>([]);
  const onPurchased = (name: string) => setBought((before) => [...before, name]);
  const trouble = useLeftPurchase(chosenId, onPurchased);
  const horse = data?.horses.find(({ id }) => id === chosenId);
  return (
    <>
      {horse && (
        <RingPanel horse={horse} isStarred={false} onStar={() => {}} onPurchased={onPurchased} />
      )}
      {[beauty, lullaby].map(({ id, name }) => (
        <button key={id} type="button" onClick={() => setChosenId(id)}>
          Choose {name}
        </button>
      ))}
      <button type="button" onClick={() => setChosenId(undefined)}>
        Shut
      </button>
      <p data-testid="trouble">{trouble}</p>
      <output data-testid="bought">{bought.join(', ')}</output>
    </>
  );
}

/** Presses Buy; the answer comes when the returned function is called. */
async function buyBeauty(answer: () => Response, gcTime?: number) {
  answerSearch({ horses: [beauty, lullaby] });
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.post('*/api/v1/marketplace/buy/:horseId', async () => {
      await held;
      return answer();
    })
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { gcTime } },
  });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 10_000 }}>
        <MemoryRouter>
          <Game />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Buy for 3,250 EQ' }));
  await waitFor(() => expect(client.isMutating()).toBe(1));
  return release;
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const trouble = () => screen.getByTestId('trouble');
const bought = () => screen.getByTestId('bought');

const sold = () =>
  HttpResponse.json(
    { success: false, message: 'Horse is not for sale', code: 'notForSale' },
    { status: 400 }
  );
const yes = () =>
  HttpResponse.json({
    success: true,
    data: {
      horseName: 'Elegant Beauty',
      salePrice: 3250,
      sellerUsername: 'Alder Hollow',
      saleId: 1,
      newBalance: 6750,
    },
  });

describe('a purchase left behind', () => {
  it.each(['Choose Ivory Lullaby', 'Shut'])('names the refused horse after: %s', async (leave) => {
    const release = await buyBeauty(sold);
    press(leave);
    const before = asked.length;
    release();
    await waitFor(() =>
      expect(trouble()).toHaveTextContent(
        'Elegant Beauty was not bought. This horse is no longer for sale. It was sold or taken off sale.'
      )
    );
    await waitFor(() => expect(asked.length).toBeGreaterThan(before));
  });

  it('is celebrated once when it went through, also back at the same horse', async () => {
    const release = await buyBeauty(yes);
    press('Choose Ivory Lullaby');
    press('Choose Elegant Beauty');
    release();
    await waitFor(() => expect(bought()).toHaveTextContent(/^Elegant Beauty$/));
    await delay(50);
    expect(bought()).toHaveTextContent(/^Elegant Beauty$/);
    expect(trouble()).toBeEmptyDOMElement();
  });

  it('does not say "not bought" when no answer came', async () => {
    const release = await buyBeauty(() => HttpResponse.error());
    press('Choose Ivory Lullaby');
    release();
    await waitFor(() =>
      expect(trouble()).toHaveTextContent(
        'No answer came about Elegant Beauty. If the purchase went through, the horse is in your stable.'
      )
    );
  });

  it('says nothing here when the horse is still in the ring', async () => {
    const release = await buyBeauty(sold);
    release();
    await screen.findByRole('alert');
    expect(trouble()).toBeEmptyDOMElement();
  });

  it('names the refused horse when the player left the catalog and came back to it', async () => {
    const release = await buyBeauty(sold);
    press('Go away');
    press('Come back');
    // She is in the ring again, but the panel that was pressed is gone.
    expect(await screen.findByRole('button', { name: 'Buy for 3,250 EQ' })).toBeInTheDocument();
    release();
    await waitFor(() => expect(trouble()).toHaveTextContent('Elegant Beauty was not bought.'));
  });

  /** The answer comes while the player is on another page, and is forgotten as soon as it may be. */
  async function answeredWhileAway(answer: () => Response) {
    const release = await buyBeauty(answer, 0);
    press('Go away');
    release();
    await waitFor(() => expect(clients[0].isMutating()).toBe(0));
    await delay(30);
    press('Come back');
  }
  const goAndComeBack = async () => {
    press('Go away');
    press('Come back');
    await screen.findByRole('button', { name: 'Buy for 3,250 EQ' });
  };

  it.each([
    ['refused', sold, /^Elegant Beauty was not bought\. This horse is no longer for sale/],
    ['lost', () => HttpResponse.error(), /^No answer came about Elegant Beauty\./],
  ])('tells an answer that came while the player was away, once: %s', async (_, answer, words) => {
    await answeredWhileAway(answer);
    await waitFor(() => expect(trouble()).toHaveTextContent(words));
    expect(bought()).toBeEmptyDOMElement();
    await goAndComeBack();
    expect(trouble()).toBeEmptyDOMElement();
  });

  it('celebrates once a purchase that went through while the player was away', async () => {
    await answeredWhileAway(yes);
    await waitFor(() => expect(bought()).toHaveTextContent(/^Elegant Beauty$/));
    expect(trouble()).toBeEmptyDOMElement();
    await goAndComeBack();
    expect(bought()).toBeEmptyDOMElement();
  });

  it('does not repeat on return what the ring has said already', async () => {
    const release = await buyBeauty(sold);
    release();
    await screen.findByRole('alert');
    await goAndComeBack();
    expect(trouble()).toBeEmptyDOMElement();
  });
});
