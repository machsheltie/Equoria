/**
 * "Breed to <stallion> (<fee>)" and the mare picker (Equoria-q4uem.9).
 *
 * Owner rulings q91/q94/q106 (2026-10-26/27): the button names the fee; the
 * player picks a mare and that is the one click. Her own stallion: free and at
 * once. A Public Stud: at once, fee charged. A Private Stud: a request is sent.
 * For either stud the button is disabled when she cannot afford the fee
 * (q106 Private, q286 Public); the fee stays on it. No confirm page,
 * no foal preview, no before/after balance, no receipt.
 *
 * Real BreedToStallion, real hooks, real apiClient (CSRF included); MSW only at
 * the HTTP boundary, in the backend's response shapes.
 */

import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { delay, http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import BreedToStallion, { type BreedToStallionProps } from '../BreedToStallion';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

const myHorses = [
  {
    id: 11,
    name: 'Wren',
    sex: 'Mare',
    ageYears: 5,
    breed: { id: 1, name: 'Friesian' },
    inFoal: false,
    breedingCooldownEndsAt: null,
    pendingStudRequest: null,
    displayedHealth: 'Good',
  },
  {
    id: 12,
    name: 'Pip',
    sex: 'Mare',
    ageYears: 6,
    breed: { id: 1, name: 'Friesian' },
    inFoal: true,
    breedingCooldownEndsAt: null,
    pendingStudRequest: null,
    displayedHealth: 'Good',
  },
  {
    id: 13,
    name: 'Sprig',
    sex: 'Mare',
    ageYears: 2,
    breed: { id: 1, name: 'Friesian' },
    inFoal: false,
    breedingCooldownEndsAt: null,
    pendingStudRequest: null,
    displayedHealth: 'Good',
  },
  {
    id: 14,
    name: 'Dove',
    sex: 'Mare',
    ageYears: 7,
    breed: { id: 1, name: 'Friesian' },
    inFoal: false,
    breedingCooldownEndsAt: future,
    pendingStudRequest: null,
    displayedHealth: 'Good',
  },
  {
    id: 15,
    name: 'Ash',
    sex: 'Mare',
    ageYears: 8,
    breed: { id: 1, name: 'Friesian' },
    inFoal: false,
    breedingCooldownEndsAt: null,
    pendingStudRequest: { id: 3, stallionId: 9, stallionName: 'Other' },
    displayedHealth: 'Good',
  },
  {
    id: 16,
    name: 'Clover',
    sex: 'Mare',
    ageYears: 5,
    breed: { id: 2, name: 'Welsh Cob' },
    inFoal: false,
    breedingCooldownEndsAt: null,
    pendingStudRequest: null,
    displayedHealth: 'Good',
  },
  {
    id: 17,
    name: 'Bram',
    sex: 'Stallion',
    ageYears: 5,
    breed: { id: 1, name: 'Friesian' },
    inFoal: false,
    breedingCooldownEndsAt: null,
    pendingStudRequest: null,
    displayedHealth: 'Good',
  },
];

const stallion = { id: 99, name: 'Moonrise Sonata', breed: 'Friesian' };

function serveHorses(data: unknown[] = myHorses) {
  server.use(http.get(`${base}/api/v1/horses`, () => HttpResponse.json({ success: true, data })));
}

function renderBreed(
  props: Partial<BreedToStallionProps> = {},
  money = 5000,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
) {
  return render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money }}>
        <MemoryRouter>
          <BreedToStallion
            stallion={stallion}
            kind="public"
            fee={500}
            ownerName="Alder Hollow"
            {...props}
          />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('BreedToStallion', () => {
  it('names the fee on the button and greys out mares who cannot go, saying why', async () => {
    serveHorses();
    const user = userEvent.setup();
    renderBreed();

    await user.click(screen.getByRole('button', { name: 'Breed to Moonrise Sonata (500 EQ)' }));
    const select = await screen.findByLabelText('Choose one of your mares');
    const options = within(select).getAllByRole('option');
    const byText = (text: RegExp) =>
      options.find((o) => text.test(o.textContent ?? '')) as HTMLOptionElement;

    expect(byText(/^Wren/).disabled).toBe(false);
    expect(byText(/Pip · already in foal/).disabled).toBe(true);
    expect(byText(/Sprig · under 3/).disabled).toBe(true);
    expect(byText(/Dove · resting until/).disabled).toBe(true);
    expect(byText(/Ash · a request is already waiting/).disabled).toBe(true);
    expect(byText(/Clover · a different breed/).disabled).toBe(true);
    expect(options.some((o) => /Bram/.test(o.textContent ?? ''))).toBe(false);
  });

  it('a Public Stud: choosing the mare books at once with the fee she saw, and says so in place', async () => {
    serveHorses();
    const seen: { body: unknown; csrf: string | null }[] = [];
    server.use(
      http.post(`${base}/api/v1/studs/99/bookings`, async ({ request }) => {
        seen.push({ body: await request.json(), csrf: request.headers.get('X-CSRF-Token') });
        return HttpResponse.json({
          success: true,
          data: { pregnancyStarted: true, newBalance: 4500 },
        });
      })
    );
    const user = userEvent.setup();
    renderBreed();

    await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    await user.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');

    expect(
      await screen.findByText('Wren is in foal to Moonrise Sonata. The foal is due in 7 days.')
    ).toBeInTheDocument();
    expect(seen).toHaveLength(1);
    expect(seen[0].body).toEqual({ damId: 11, expectedStudFee: 500 });
    expect(seen[0].csrf).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Wren' })).toHaveAttribute('href', '/horses/11');
    expect(screen.queryByText(/4,?500/)).not.toBeInTheDocument();
    expect(screen.queryByText(/receipt|balance/i)).not.toBeInTheDocument();
  });

  it('a Private Stud: choosing the mare sends a request', async () => {
    serveHorses();
    const seen: unknown[] = [];
    server.use(
      http.post(`${base}/api/v1/studs/99/requests`, async ({ request }) => {
        seen.push(await request.json());
        return HttpResponse.json({ success: true, data: { requestId: 7 } }, { status: 201 });
      })
    );
    const user = userEvent.setup();
    renderBreed({ kind: 'private' });

    await user.click(screen.getByRole('button', { name: 'Breed to Moonrise Sonata (500 EQ)' }));
    await user.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');

    expect(
      await screen.findByText('Your request for Wren is with Alder Hollow.')
    ).toBeInTheDocument();
    expect(seen).toEqual([{ damId: 11, expectedStudFee: 500 }]);
  });

  it('q106: a Private request she cannot afford is disabled', () => {
    serveHorses();
    renderBreed({ kind: 'private' }, 499);

    expect(
      screen.getByRole('button', { name: 'Breed to Moonrise Sonata (500 EQ)' })
    ).toBeDisabled();
    expect(screen.getByText('You need 500 EQ to ask for Moonrise Sonata.')).toBeInTheDocument();
  });

  it('q286: a Public Stud she cannot afford is disabled, the fee still on the button', () => {
    serveHorses();
    renderBreed({ kind: 'public' }, 499);

    expect(
      screen.getByRole('button', { name: 'Breed to Moonrise Sonata (500 EQ)' })
    ).toBeDisabled();
    expect(screen.getByText('You need 500 EQ to breed to Moonrise Sonata.')).toBeInTheDocument();
  });

  it('q286: a Public Stud she can just afford stays open', () => {
    serveHorses();
    renderBreed({ kind: 'public' }, 500);

    expect(screen.getByRole('button', { name: 'Breed to Moonrise Sonata (500 EQ)' })).toBeEnabled();
    expect(screen.queryByText(/You need 500 EQ/)).not.toBeInTheDocument();
  });

  it('her own stallion is free, so an empty purse never disables it', () => {
    serveHorses();
    renderBreed({ kind: 'own', fee: 0, ownerName: null }, 0);

    expect(screen.getByRole('button', { name: 'Breed to Moonrise Sonata' })).toBeEnabled();
    expect(screen.queryByText(/You need/)).not.toBeInTheDocument();
  });

  it('her own stallion: no fee on the button, and the pair is bred free', async () => {
    serveHorses();
    const seen: unknown[] = [];
    server.use(
      http.post(`${base}/api/v1/horses/foals`, async ({ request }) => {
        seen.push(await request.json());
        return HttpResponse.json({ success: true, data: { pregnancyStarted: true } });
      })
    );
    const user = userEvent.setup();
    renderBreed({ kind: 'own', fee: 0, ownerName: null });

    await user.click(screen.getByRole('button', { name: 'Breed to Moonrise Sonata' }));
    await user.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');

    expect(
      await screen.findByText('Wren is in foal to Moonrise Sonata. The foal is due in 7 days.')
    ).toBeInTheDocument();
    expect(seen).toEqual([{ sireId: 99, damId: 11 }]);
  });

  it('a refusal is said in authored words, never the server message or code, and her choice stays', async () => {
    serveHorses();
    server.use(
      http.post(`${base}/api/v1/studs/99/requests`, () =>
        HttpResponse.json(
          { success: false, code: 'insufficientFunds', message: 'SERVER-SIDE-TEXT you need 500' },
          { status: 400 }
        )
      )
    );
    const user = userEvent.setup();
    // The balance read said she could pay; the server, the authority, says no.
    renderBreed({ kind: 'private' });

    await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    const select = await screen.findByLabelText('Choose one of your mares');
    await user.selectOptions(select, '11');

    expect(
      await screen.findByText("You don't have enough EQ for this stud fee.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/SERVER-SIDE-TEXT|insufficientFunds/)).not.toBeInTheDocument();
    expect((select as HTMLSelectElement).value).toBe('11');
  });

  it('when her mares cannot load, it says so and Try again recovers', async () => {
    let failing = true;
    server.use(
      http.get(`${base}/api/v1/horses`, () =>
        failing
          ? HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
          : HttpResponse.json({ success: true, data: myHorses })
      )
    );
    const user = userEvent.setup();
    renderBreed();

    await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByText(/boom/)).not.toBeInTheDocument();
    failing = false;
    await user.click(retry);

    await waitFor(() =>
      expect(screen.getByLabelText('Choose one of your mares')).toBeInTheDocument()
    );
  });

  it('with no mares at all, it says so', async () => {
    serveHorses([]);
    const user = userEvent.setup();
    renderBreed();

    await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    expect(await screen.findByText('You have no mares in your stable yet.')).toBeInTheDocument();
  });

  it('e7tgc.9: a Public Stud she cannot pay for says so in authored words', async () => {
    serveHorses();
    server.use(
      http.post(`${base}/api/v1/studs/99/bookings`, () =>
        HttpResponse.json(
          { success: false, code: 'insufficientFunds', message: 'SERVER-SIDE-TEXT' },
          { status: 400 }
        )
      )
    );
    const user = userEvent.setup();
    renderBreed();

    await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    await user.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');

    expect(
      await screen.findByText("You don't have enough EQ for this stud fee.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/SERVER-SIDE-TEXT/)).not.toBeInTheDocument();
  });

  it('e7tgc.9: a changed stud fee (409) refreshes the stallion, so the button shows the new fee', async () => {
    serveHorses();
    server.use(
      http.post(`${base}/api/v1/studs/99/bookings`, () =>
        HttpResponse.json(
          { success: false, message: 'SERVER-SIDE-TEXT', data: { studFee: 800 } },
          { status: 409 }
        )
      )
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const visitKey = ['horses', 99, 'visit'];
    const searchKey = ['marketplace', 'search', { forSale: false, atStud: true }];
    client.setQueryData(visitKey, { id: 99 });
    client.setQueryData(searchKey, { horses: [] });
    const user = userEvent.setup();
    renderBreed({}, 5000, client);

    await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    await user.selectOptions(await screen.findByLabelText('Choose one of your mares'), '11');

    expect(
      await screen.findByText(
        "Moonrise Sonata's stud terms or your mare changed. Please look again."
      )
    ).toBeInTheDocument();
    expect(client.getQueryState(visitKey)?.isInvalidated).toBe(true);
    expect(client.getQueryState(searchKey)?.isInvalidated).toBe(true);
  });

  it('aqxv4.6: from the first press the arrow keys only look, and Enter sends the mare shown', async () => {
    const other = { ...myHorses.find(({ id }) => id === 11)!, id: 77, name: 'Ivory Lullaby' };
    serveHorses([...myHorses, other]);
    const sent: unknown[] = [];
    server.use(
      http.post(`${base}/api/v1/studs/99/bookings`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json({ success: true, data: { pregnancyStarted: true } });
      })
    );
    const user = userEvent.setup();
    renderBreed();
    await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    const list = await screen.findByLabelText('Choose one of your mares');

    // A shut list on Windows: the first arrow press is already a new choice.
    for (const [value, name] of [
      ['11', 'Wren'],
      ['77', 'Ivory Lullaby'],
    ]) {
      fireEvent.keyDown(list, { key: 'ArrowDown' });
      fireEvent.change(list, { target: { value } });
      expect(list).toHaveValue(value);
      expect(screen.getByRole('status')).toHaveTextContent(`Press Enter to choose ${name}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(sent).toEqual([]);

    fireEvent.keyDown(list, { key: 'Enter' });
    expect(
      await screen.findByText(
        'Ivory Lullaby is in foal to Moonrise Sonata. The foal is due in 7 days.'
      )
    ).toBeInTheDocument();
    expect(sent).toEqual([{ damId: 77, expectedStudFee: 500 }]);
  });

  it.each([
    ['Space', { key: ' ' }],
    ['Alt and Down', { key: 'ArrowDown', altKey: true }],
  ])(
    'aqxv4.6: Enter in the list opened by %s never sends the mare looked at before',
    async (_, opens) => {
      const other = { ...myHorses.find(({ id }) => id === 11)!, id: 77, name: 'Ivory Lullaby' };
      serveHorses([...myHorses, other]);
      const sent: unknown[] = [];
      server.use(
        http.post(`${base}/api/v1/studs/99/bookings`, async ({ request }) => {
          sent.push(await request.json());
          return HttpResponse.json({ success: true, data: { pregnancyStarted: true } });
        })
      );
      const user = userEvent.setup();
      renderBreed();
      await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
      const list = await screen.findByLabelText('Choose one of your mares');
      fireEvent.keyDown(list, { key: 'ArrowDown' });
      fireEvent.change(list, { target: { value: '11' } });

      // Firefox hands the page every key of its open list, and the choice only at the end.
      fireEvent.keyDown(list, opens);
      fireEvent.keyDown(list, { key: 'ArrowDown' });
      fireEvent.keyDown(list, { key: 'Enter' });
      await new Promise((resolve) => setTimeout(resolve, 60));
      expect(sent).toEqual([]);
      fireEvent.change(list, { target: { value: '77' } });
      await waitFor(() => expect(sent).toEqual([{ damId: 77, expectedStudFee: 500 }]));
    }
  );

  it('aqxv4.6: Alt and Down only looks where it does not open the list', async () => {
    serveHorses();
    const user = userEvent.setup();
    renderBreed();
    await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    const list = await screen.findByLabelText('Choose one of your mares');
    fireEvent.keyDown(list, { key: 'ArrowDown', altKey: true });
    fireEvent.change(list, { target: { value: '11' } });
    expect(screen.getByRole('status')).toHaveTextContent('Press Enter to choose Wren.');
  });

  it('aqxv4.6: after a refusal the arrow keys look along the mares, and Enter sends the one shown', async () => {
    const other = { ...myHorses.find(({ id }) => id === 11)!, id: 77, name: 'Ivory Lullaby' };
    serveHorses([...myHorses, other]);
    const sent: unknown[] = [];
    server.use(
      http.post(`${base}/api/v1/studs/99/bookings`, async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(
          { success: false, message: 'Wren is already in foal.' },
          { status: 400 }
        );
      })
    );
    const user = userEvent.setup();
    renderBreed();
    await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    const list = await screen.findByLabelText('Choose one of your mares');
    await user.selectOptions(list, '11');
    await screen.findByText(/That breeding couldn't go ahead/);
    await waitFor(() => expect(list).toBeEnabled());

    // A shut list on Windows: every arrow press, held or not, is a new choice at once.
    for (const [value, repeat] of [
      ['77', false],
      ['11', true],
      ['77', true],
    ] as const) {
      fireEvent.keyDown(list, { key: 'ArrowDown', repeat });
      fireEvent.change(list, { target: { value } });
    }
    expect(list).toHaveValue('77');
    expect(screen.getByText('Press Enter to choose Ivory Lullaby.')).toBeInTheDocument();
    fireEvent.keyDown(list, { key: 'Enter', repeat: true });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(sent).toEqual([{ damId: 11, expectedStudFee: 500 }]);

    fireEvent.keyDown(list, { key: 'Enter' });
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toEqual({ damId: 77, expectedStudFee: 500 });

    // By pointer, choosing the mare is still the one click.
    await waitFor(() => expect(list).toBeEnabled());
    await user.selectOptions(list, '11');
    await waitFor(() => expect(sent).toHaveLength(3));
  });

  it('aqxv4.6: after a lost connection the only mare can be chosen again, and nothing is sent before', async () => {
    serveHorses(myHorses.filter(({ id }) => id === 11));
    const sent: unknown[] = [];
    server.use(
      http.post(`${base}/api/v1/studs/99/bookings`, async ({ request }) => {
        sent.push(await request.json());
        return sent.length === 1
          ? HttpResponse.error()
          : HttpResponse.json({ success: true, data: { pregnancyStarted: true } });
      })
    );
    const user = userEvent.setup();
    renderBreed();
    await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    const list = await screen.findByLabelText<HTMLSelectElement>('Choose one of your mares');
    // As a browser does it: opened first, and no change for the choice the list stands on.
    const chooseWren = () => {
      fireEvent.pointerDown(list);
      if (list.value !== '11') fireEvent.change(list, { target: { value: '11' } });
    };
    chooseWren();
    await screen.findByRole('alert');
    await waitFor(() => expect(list).toBeEnabled());
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(sent).toHaveLength(1);
    chooseWren();
    expect(
      await screen.findByText('Wren is in foal to Moonrise Sonata. The foal is due in 7 days.')
    ).toBeInTheDocument();
    expect(sent).toHaveLength(2);
  });

  it('aqxv4.6: Enter never sends a refused mare who cannot go any more', async () => {
    serveHorses();
    const sent: unknown[] = [];
    server.use(
      http.post(`${base}/api/v1/studs/99/bookings`, async ({ request }) => {
        sent.push(await request.json());
        serveHorses(myHorses.map((each) => (each.id === 11 ? { ...each, inFoal: true } : each)));
        return HttpResponse.json({ success: false, message: 'server words' }, { status: 409 });
      })
    );
    const user = userEvent.setup();
    renderBreed();
    await user.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    const list = await screen.findByLabelText('Choose one of your mares');
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.change(list, { target: { value: '11' } });
    fireEvent.keyDown(list, { key: 'Enter' });
    expect(await screen.findByRole('option', { name: /Wren · already in foal/ })).toBeDisabled();
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.keyDown(list, { key: 'Enter' });
    expect(screen.queryByText(/Press Enter/)).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(sent).toHaveLength(1);
  });

  /**
   * A finger on an iPhone's list. WebKit remembers the last choice (HTMLSelectElement,
   * m_lastOnChangeIndex) and gives no change for the same one again. A focus event renews
   * that memory; setting the list from code does not. (On a Mac opening the list renews it too.)
   */
  function iphoneList(list: HTMLSelectElement) {
    let remembered = -1;
    list.addEventListener('focus', () => {
      remembered = list.selectedIndex;
    });
    return (value: string, isOpen = false) => {
      if (!isOpen) {
        fireEvent.pointerDown(list);
        act(() => list.focus());
      }
      const picked = [...list.options].findIndex((option) => option.value === value);
      if (picked === list.selectedIndex) return;
      act(() => {
        list.selectedIndex = picked;
        if (picked === remembered) return;
        remembered = picked;
        list.dispatchEvent(new Event('change', { bubbles: true }));
      });
    };
  }

  /** Every booking and request sent; the first is refused when asked for. */
  function answerStud(refusal?: { status: number; code?: string }) {
    const sent: { path: string; body: unknown }[] = [];
    const answer = async ({ request }: { request: Request }) => {
      sent.push({
        path: new URL(request.url).pathname.replace('/api/v1/studs/99/', ''),
        body: await request.json(),
      });
      // As over a network: the page shows that it waits.
      await delay(30);
      if (refusal && sent.length === 1) {
        const { status, code } = refusal;
        return HttpResponse.json({ success: false, message: 'server words', code }, { status });
      }
      return HttpResponse.json({ success: true, data: { pregnancyStarted: true, requestId: 7 } });
    };
    server.use(
      http.post(`${base}/api/v1/studs/99/bookings`, answer),
      http.post(`${base}/api/v1/studs/99/requests`, answer)
    );
    return sent;
  }

  /** The open mare list of a stallion whose terms the test can change, as a new read does. */
  async function openMares(first: Partial<BreedToStallionProps> = {}) {
    serveHorses(myHorses.filter(({ id }) => id === 11));
    let show = (_: Partial<BreedToStallionProps>) => {};
    function Stallion() {
      const [terms, setTerms] = React.useState(first);
      show = setTerms;
      return (
        <BreedToStallion
          stallion={stallion}
          kind="public"
          fee={500}
          ownerName="Alder Hollow"
          {...terms}
        />
      );
    }
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MockAuthProvider userOverrides={{ money: 5000 }}>
          <MemoryRouter>
            <Stallion />
            <button type="button">Elsewhere</button>
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: /Breed to Moonrise Sonata/ }));
    const list = await screen.findByLabelText<HTMLSelectElement>('Choose one of your mares');
    return {
      list,
      pick: iphoneList(list),
      termsBecome: (terms: Partial<BreedToStallionProps>) => act(() => show(terms)),
    };
  }

  const pause = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));

  it.each(['the list', 'nothing'])(
    'aqxv4.6: the only mare is sent again by finger on an iPhone when %s kept the focus',
    async (kept) => {
      const sent = answerStud({ status: 400 });
      const { list, pick } = await openMares();
      pick('11');
      // Some browsers take the focus from the shut list, others leave it there.
      if (kept === 'nothing') {
        await waitFor(() => expect(list).toBeDisabled());
        act(() => {
          const button = screen.getByRole('button', { name: 'Elsewhere' });
          button.focus();
          button.blur();
        });
      }
      await screen.findByRole('alert');
      await waitFor(() => expect(list).toBeEnabled());
      await pause(60);
      expect(sent).toHaveLength(1);
      expect(list).toHaveValue('11');
      expect(list).toHaveFocus();
      pick('11');
      await screen.findByText(/Wren is in foal to Moonrise Sonata/);
      expect(sent).toHaveLength(2);
    }
  );

  /**
   * Safari 27.2 on a Mac, seen on 2026-12-29: its menu can swallow the end of a press, and the
   * next press on the list then comes as a mousedown alone, without a pointerdown.
   */
  const openOnMac = (list: HTMLSelectElement) => {
    fireEvent.mouseDown(list);
    act(() => list.focus());
  };

  it('aqxv4.6: the only mare is sent again when Safari on a Mac opens the list by mousedown alone', async () => {
    const sent = answerStud({ status: 400 });
    const { list, pick } = await openMares();
    pick('11');
    await screen.findByRole('alert');
    await waitFor(() => expect(list).toHaveValue('11'));
    await waitFor(() => expect(list).toBeEnabled());
    openOnMac(list);
    expect(list).toHaveValue('');
    pick('11', true);
    await screen.findByText(/Wren is in foal to Moonrise Sonata/);
    expect(sent).toHaveLength(2);
  });

  it('aqxv4.6: a list opened by mousedown alone agrees to the terms shown then', async () => {
    const sent = answerStud();
    const { list, pick, termsBecome } = await openMares();
    fireEvent.pointerDown(list);
    act(() => list.focus());
    termsBecome({ fee: 700 });
    openOnMac(list);
    pick('11', true);
    await screen.findByText(/Open Wren/);
    expect(sent).toEqual([{ path: 'bookings', body: { damId: 11, expectedStudFee: 700 } }]);
  });

  const termsNow = {
    'a new fee': {
      now: { fee: 700 },
      words: /stud terms changed.*Nothing was sent.*Public Stud at 700 EQ/,
      sends: { path: 'bookings', body: { damId: 11, expectedStudFee: 700 } },
    },
    'Private to Public at the same fee': {
      first: { kind: 'private' as const },
      now: { kind: 'public' as const },
      words: /stud terms changed.*Nothing was sent.*Public Stud at 500 EQ.*at once/,
      sends: { path: 'bookings', body: { damId: 11, expectedStudFee: 500 } },
    },
    'Public to Private at the same fee': {
      now: { kind: 'private' as const },
      words: /stud terms changed.*Nothing was sent.*Private Stud at 500 EQ.*request/,
      sends: { path: 'requests', body: { damId: 11, expectedStudFee: 500 } },
    },
  };

  it.each(Object.entries(termsNow))(
    'aqxv4.6: a choice in a list opened before %s sends nothing, says so, and a fresh one agrees',
    async (_, { now, words, sends, ...rest }) => {
      const sent = answerStud();
      const first = 'first' in rest ? rest.first : {};
      const { list, pick, termsBecome } = await openMares(first);
      fireEvent.pointerDown(list);
      act(() => list.focus());
      termsBecome({ ...first, ...now });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      // Chosen in the list that is still open: no new press on it.
      act(() => {
        list.selectedIndex = 1;
        list.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(await screen.findByRole('alert')).toHaveTextContent(words);
      expect(list).toHaveValue('');
      await pause(60);
      expect(sent).toEqual([]);

      pick('11');
      await screen.findByText(/Open Wren/);
      expect(sent).toEqual([sends]);
    }
  );

  it('aqxv4.6: a mare not sent under changed terms can be chosen again by finger on an iPhone', async () => {
    const sent = answerStud();
    const { list, pick, termsBecome } = await openMares();
    fireEvent.pointerDown(list);
    act(() => list.focus());
    termsBecome({ fee: 700 });
    pick('11', true);
    await screen.findByText(/stud terms changed.*Nothing was sent/);
    await pause(60);
    expect(sent).toEqual([]);

    pick('11');
    await screen.findByText(/Open Wren/);
    expect(sent).toEqual([{ path: 'bookings', body: { damId: 11, expectedStudFee: 700 } }]);
  });

  it('aqxv4.6: Enter on a mare looked at before the terms changed sends nothing either', async () => {
    const sent = answerStud();
    const { list, termsBecome } = await openMares({ kind: 'private' });
    act(() => list.focus());
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.change(list, { target: { value: '11' } });
    termsBecome({ kind: 'public' });
    await pause(600);
    fireEvent.keyDown(list, { key: 'Enter' });
    expect(await screen.findByRole('alert')).toHaveTextContent(/stud terms changed/);
    await pause(60);
    expect(sent).toEqual([]);

    for (const _ of [1, 2]) fireEvent.keyDown(list, { key: 'Enter' });
    await pause(60);
    expect(sent).toEqual([]);
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.change(list, { target: { value: '11' } });
    fireEvent.keyDown(list, { key: 'Enter' });
    await screen.findByText(/Open Wren/);
    expect(sent).toEqual([{ path: 'bookings', body: { damId: 11, expectedStudFee: 500 } }]);
  });

  it('aqxv4.6: a list opened after the terms changed sends at once, with no words before', async () => {
    const sent = answerStud();
    const { pick, termsBecome } = await openMares();
    termsBecome({ fee: 700 });
    pick('11');
    await screen.findByText(/Open Wren/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(sent).toEqual([{ path: 'bookings', body: { damId: 11, expectedStudFee: 700 } }]);
  });

  it('aqxv4.6: points to the new fee on the button only once it is there', async () => {
    answerStud({ status: 409, code: 'studFeeChanged' });
    const { pick, termsBecome } = await openMares();
    pick('11');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The stud fee changed. Nothing was charged.'
    );
    expect(screen.queryByText(/The button shows/)).not.toBeInTheDocument();
    termsBecome({ fee: 700 });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The stud fee changed. The button shows the new fee.'
    );
  });
});
