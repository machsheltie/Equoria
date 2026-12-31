/**
 * A booking on another player's horse page whose answer comes while the player looks at another
 * of the horse's tabs (Equoria-aqxv4.7): the Stud / Sale tab says it on the way back, once, and
 * a second press is not possible while the first still runs.
 *
 * The real HorseDetailPage with the app's query client; MSW answers at the HTTP boundary.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { createAppQueryClient } from '@/lib/queryClient';
import HorseDetailPage from '@/pages/HorseDetailPage';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';

const sonata = {
  id: 99,
  name: 'Moonrise Sonata',
  breed: 'Friesian',
  sex: 'Stallion',
  age: 7,
  colorName: 'Black',
  imageUrl: null,
  stats: {},
  revealedTraits: { positive: [], negative: [] },
  displayedHealth: 'Good',
  dateOfBirth: '2020-01-01T00:00:00.000Z',
  sire: null,
  dam: null,
  owner: { username: 'Alder Hollow' },
  isOwn: false,
  stud: { mode: 'public', fee: 500 },
  forSale: false,
  salePrice: null,
};

const wren = {
  id: 11,
  name: 'Wren',
  sex: 'Mare',
  ageYears: 5,
  breed: { id: 1, name: 'Friesian' },
  inFoal: false,
  breedingCooldownEndsAt: null,
  pendingStudRequest: null,
  displayedHealth: 'Good',
};

let client: QueryClient;
let release = () => {};
afterEach(() => {
  release();
  client.clear();
});

const settle = () => act(() => delay(60));
const breed = () => screen.getByRole('button', { name: /^Breed to Moonrise Sonata/ });
const openTab = async (name: RegExp) => {
  await userEvent.click(screen.getByRole('tab', { name }));
  await settle();
};
const told = (words: string) => screen.queryAllByText(words).length;

/** Opens his page and books Wren; the answer comes when the returned function is called. */
async function book(reply: () => Response) {
  const sent = { bookings: 0 };
  const answered = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get('*/api/v1/horses', () => HttpResponse.json({ success: true, data: [wren] })),
    http.get('*/api/v1/horses/99', () =>
      HttpResponse.json({ success: false, message: 'server words' }, { status: 404 })
    ),
    http.get('*/api/v1/horses/99/visit', () => HttpResponse.json({ success: true, data: sonata })),
    http.post('*/api/v1/studs/99/bookings', async () => {
      sent.bookings += 1;
      await answered;
      return reply();
    })
  );
  client = createAppQueryClient();
  render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <MemoryRouter initialEntries={['/horses/99?tab=stud-sale']}>
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await userEvent.click(await screen.findByRole('button', { name: /^Breed to / }));
  await userEvent.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');
  await waitFor(() => expect(sent.bookings).toBe(1));
  return {
    sent,
    answer: async () => {
      release();
      await settle();
    },
  };
}

const answers: [string, () => Response, string][] = [
  [
    'yes',
    () => HttpResponse.json({ success: true, data: { pregnancyStarted: true } }),
    'Wren is in foal to Moonrise Sonata. The foal is due in 7 days.',
  ],
  [
    'refused',
    () =>
      HttpResponse.json(
        { success: false, message: 'server words', code: 'insufficientFunds' },
        { status: 400 }
      ),
    "You don't have enough EQ for this stud fee.",
  ],
];

describe('A booking awaited while the player looks at another tab of his page', () => {
  it.each(answers)(
    'answered there, it is told once on the way back: %s',
    async (_, reply, words) => {
      const { answer } = await book(reply);
      await openTab(/Overview/);
      await answer();
      expect(told(words)).toBe(0);
      await openTab(/Stud \/ Sale/);
      expect(told(words)).toBe(1);
      expect(breed()).toBeEnabled();

      await openTab(/Overview/);
      await openTab(/Stud \/ Sale/);
      expect(told(words)).toBe(0);
    }
  );

  it.each(answers)('still awaited on the way back, he is busy: %s', async (_, reply, words) => {
    const { sent, answer } = await book(reply);
    await openTab(/Overview/);
    await openTab(/Stud \/ Sale/);
    expect(screen.getByText('Breeding…')).toHaveAttribute('role', 'status');
    expect(breed()).toBeDisabled();
    await answer();
    expect(told(words)).toBe(1);
    expect(breed()).toBeEnabled();
    expect(sent.bookings).toBe(1);
  });
});
