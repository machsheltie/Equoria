/**
 * VeterinarianPage — two services with horse dropdowns (owner ruling
 * 2026-10-26, q78, Equoria-7dmzp).
 *
 * Old contract (retired with this ruling, with VeterinarianPage.tabSwitch and
 * VeterinarianPage.fourState): My Horses / Services tabs, a horse-card grid and
 * four bookable services. New ruling: no tabs; exactly two centred service
 * boxes, "Vet Horse" and "Run Panel", each with a dropdown of the player's
 * horses. A horse already vetted or already tested is greyed out (disabled
 * option); retired horses are not listed (the server leaves them out).
 *
 * Owner ruling 2026-10-27 (old contract: a flat "Vet Horse 100" button, and a
 * confirmation that stated the remaining balance): the health check costs 100 per
 * vet-health level below Excellent, the button shows the chosen horse's fee, and
 * the confirmation is one line with no balance (no receipts, ruling 2026-10-26).
 *
 * The four honest async states of the old fourState suite are kept: a failed or
 * empty fetch never leaves a permanent loading dead-end.
 *
 * Equoria-6ylxn.1 (old contract: a booking sent only the horse and the service, and
 * every 409 read as already vetted or tested): a booking also sends `price`, the fee on
 * the button. A `priceChanged` refusal says so, shows the new fee and keeps the horse.
 *
 * Owner ruling Q-DESK-1194 (Equoria-a35kp): after a health check, a horse whose hunger
 * is Fair or Bad reads "The vet has treated <name>, but it is hungry. Feed it to bring
 * its health up." without saying "Excellent health"; Good and Very Good read "<name> is
 * in Excellent health." as before; the genetics panel is untouched.
 * Old contract (Equoria-7oij7): both sentences were shown together for a hungry horse.
 *
 * Real page, real hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { server } from '@/test/msw/server';
import VeterinarianPage from '../VeterinarianPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const SERVICES = `${base}/api/v1/vet/services`;
const HORSES = `${base}/api/v1/vet/horses`;
const BOOK = `${base}/api/v1/vet/book-appointment`;

const services = [
  {
    id: 'health-check',
    name: 'General Health Check',
    description: 'Restores a horse to Excellent health',
    cost: 100,
    costNote: '100 coins at Very Good health, 100 more for each level below',
    actionLabel: 'Vet Horse',
  },
  {
    id: 'genetic-testing',
    name: 'Genetic Testing',
    description: 'A color genetics panel.',
    cost: 500,
    actionLabel: 'Run Panel',
  },
];

const horses = [
  {
    id: 1,
    name: 'Due Mare',
    vetted: false,
    geneticsTested: false,
    vetHealth: 'Bad',
    healthCheckFee: 400,
  },
  {
    id: 2,
    name: 'Fresh Mare',
    vetted: true,
    geneticsTested: false,
    vetHealth: 'Excellent',
    healthCheckFee: null,
  },
  {
    id: 3,
    name: 'Tested Mare',
    vetted: false,
    geneticsTested: true,
    vetHealth: 'Very Good',
    healthCheckFee: 100,
  },
];

function stub(
  opts: { servicesBody?: unknown; horsesBody?: unknown; servicesStatus?: number } = {}
) {
  server.use(
    http.get(SERVICES, () =>
      opts.servicesStatus
        ? HttpResponse.json({ success: false, message: 'down' }, { status: opts.servicesStatus })
        : HttpResponse.json({ success: true, data: opts.servicesBody ?? services })
    ),
    http.get(HORSES, () => HttpResponse.json({ success: true, data: opts.horsesBody ?? horses }))
  );
}

function renderPage(entry = '/vet') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return {
    queryClient: qc,
    ...render(
      <QueryClientProvider client={qc}>
        <MockAuthProvider>
          <MemoryRouter initialEntries={[entry]}>
            <VeterinarianPage />
          </MemoryRouter>
        </MockAuthProvider>
      </QueryClientProvider>
    ),
  };
}

const optionNamed = (box: HTMLElement, text: RegExp) =>
  within(box).getByRole('option', { name: text }) as HTMLOptionElement;

describe('VeterinarianPage (Equoria-7dmzp)', () => {
  beforeEach(() => stub());

  it('shows exactly two service boxes, no tabs and no My Horses', async () => {
    renderPage();
    const check = await screen.findByTestId('service-box-health-check');
    const panel = screen.getByTestId('service-box-genetic-testing');

    expect(
      within(check).getByRole('heading', { name: 'General Health Check' })
    ).toBeInTheDocument();
    expect(within(panel).getByRole('heading', { name: 'Genetic Testing' })).toBeInTheDocument();
    expect(screen.getAllByTestId(/^service-box-/)).toHaveLength(2);
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.queryByText(/my horses/i)).not.toBeInTheDocument();
    // Before a horse is chosen the button shows the base fee.
    expect(within(check).getByRole('button', { name: /vet horse/i })).toHaveTextContent('100');
    expect(within(panel).getByRole('button', { name: /run panel/i })).toHaveTextContent('500');
  });

  it('greys out horses already vetted in the health check and already tested in the panel', async () => {
    renderPage();
    const check = await screen.findByTestId('service-box-health-check');
    const panel = screen.getByTestId('service-box-genetic-testing');

    expect(optionNamed(check, /Due Mare/).disabled).toBe(false);
    expect(optionNamed(check, /Fresh Mare/).disabled).toBe(true);
    expect(optionNamed(check, /Fresh Mare/)).toHaveTextContent(/already vetted/i);
    expect(optionNamed(check, /Tested Mare/).disabled).toBe(false);

    expect(optionNamed(panel, /Due Mare/).disabled).toBe(false);
    expect(optionNamed(panel, /Fresh Mare/).disabled).toBe(false);
    expect(optionNamed(panel, /Tested Mare/).disabled).toBe(true);
    expect(optionNamed(panel, /Tested Mare/)).toHaveTextContent(/already tested/i);
  });

  it('lists only the horses the server sends, so a retired horse never appears', async () => {
    renderPage();
    await screen.findByTestId('service-box-health-check');
    expect(screen.queryByRole('option', { name: /Retired/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('option', { name: /Due Mare/ })).toHaveLength(2);
  });

  it('keeps the button disabled until a horse is chosen, then books it', async () => {
    let body: unknown;
    server.use(
      http.post(BOOK, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({
          success: true,
          data: {
            horse: {
              id: 1,
              name: 'Due Mare',
              lastVettedDate: '2026-10-26',
              colorGeneticsTested: false,
            },
            service: services[0],
            cost: 400,
            remainingMoney: 900,
          },
        });
      })
    );
    const user = userEvent.setup();
    renderPage();
    const check = await screen.findByTestId('service-box-health-check');
    const button = within(check).getByRole('button', { name: /vet horse/i });
    expect(button).toBeDisabled();

    await user.selectOptions(within(check).getByRole('combobox'), '1');
    expect(button).toBeEnabled();
    expect(button).toHaveTextContent('400');
    await user.click(button);

    expect(await within(check).findByText('Due Mare is in Excellent health.')).toBeInTheDocument();
    expect(within(check).queryByText(/remaining|balance|900/i)).not.toBeInTheDocument();
    expect(body).toEqual({ horseId: 1, serviceId: 'health-check', price: 400 });
  });

  it('shows the fee of whichever horse is chosen on the Vet Horse button', async () => {
    const user = userEvent.setup();
    renderPage();
    const check = await screen.findByTestId('service-box-health-check');
    const button = within(check).getByRole('button', { name: /vet horse/i });
    await user.selectOptions(within(check).getByRole('combobox'), '1');
    expect(button).toHaveTextContent('400');
    await user.selectOptions(within(check).getByRole('combobox'), '3');
    expect(button).toHaveTextContent('100');
    expect(button).not.toHaveTextContent('400');
  });

  it('tells the player to feed a vetted horse that is still unwell from hunger', async () => {
    server.use(
      http.post(BOOK, () =>
        HttpResponse.json({
          success: true,
          data: {
            horse: {
              id: 1,
              name: 'Due Mare',
              lastVettedDate: '2026-10-27',
              colorGeneticsTested: false,
              vetHealth: 'Excellent',
              feedHealth: 'Bad',
              displayedHealth: 'Good',
            },
            service: services[0],
            cost: 400,
            remainingMoney: 900,
          },
        })
      )
    );
    const user = userEvent.setup();
    renderPage();
    const check = await screen.findByTestId('service-box-health-check');
    await user.selectOptions(within(check).getByRole('combobox'), '1');
    await user.click(within(check).getByRole('button', { name: /vet horse/i }));
    const confirmation = await within(check).findByText(
      'The vet has treated Due Mare, but it is hungry. Feed it to bring its health up.'
    );
    expect(confirmation).toBeInTheDocument();
    expect(confirmation).not.toHaveTextContent(/Excellent health/i);
    expect(within(check).queryByText(/is in Excellent health/i)).not.toBeInTheDocument();
  });

  // Equoria-7oij7 + Equoria-a35kp (Q-DESK-1194): a mare of 21 in foal always reads
  // 'retired' as her shown health, so only her hunger itself says whether she needs
  // feeding. Old contract (Equoria-7oij7): both sentences for a hungry horse. New
  // ruling (Q-DESK-1194): the ruled sentence with no "Excellent health" for Fair/Bad;
  // Good and Very Good read as today.
  it.each([
    ['Very Good', 'Due Mare is in Excellent health.', false],
    ['Good', 'Due Mare is in Excellent health.', false],
    [
      'Fair',
      'The vet has treated Due Mare, but it is hungry. Feed it to bring its health up.',
      true,
    ],
    [
      'Bad',
      'The vet has treated Due Mare, but it is hungry. Feed it to bring its health up.',
      true,
    ],
  ])(
    'a retired mare in foal with %s hunger: reads ruled wording',
    async (feedHealth, expected, hungry) => {
      server.use(
        http.post(BOOK, () =>
          HttpResponse.json({
            success: true,
            data: {
              horse: {
                id: 1,
                name: 'Due Mare',
                lastVettedDate: '2026-10-27',
                colorGeneticsTested: false,
                vetHealth: 'retired',
                feedHealth,
                displayedHealth: 'retired',
              },
              service: services[0],
              cost: 400,
              remainingMoney: 900,
            },
          })
        )
      );
      const user = userEvent.setup();
      renderPage();
      const check = await screen.findByTestId('service-box-health-check');
      await user.selectOptions(within(check).getByRole('combobox'), '1');
      await user.click(within(check).getByRole('button', { name: /vet horse/i }));
      const confirmation = await within(check).findByText(expected);
      expect(confirmation).toBeInTheDocument();
      if (hungry) {
        expect(confirmation).not.toHaveTextContent(/Excellent health/i);
        expect(within(check).queryByText(/is in Excellent health/i)).not.toBeInTheDocument();
      } else {
        expect(within(check).queryByText(/hungry/i)).not.toBeInTheDocument();
      }
    }
  );

  it('leaves the genetics panel wording unchanged even when the horse is hungry', async () => {
    server.use(
      http.post(BOOK, () =>
        HttpResponse.json({
          success: true,
          data: {
            horse: {
              id: 1,
              name: 'Due Mare',
              lastVettedDate: '2026-10-27',
              colorGeneticsTested: true,
              vetHealth: 'Bad',
              feedHealth: 'Bad',
              displayedHealth: 'Bad',
            },
            service: services[1],
            cost: 500,
            remainingMoney: 900,
          },
        })
      )
    );
    const user = userEvent.setup();
    renderPage();
    const panel = await screen.findByTestId('service-box-genetic-testing');
    await user.selectOptions(within(panel).getByRole('combobox'), '1');
    await user.click(within(panel).getByRole('button', { name: /run panel/i }));
    expect(await within(panel).findByText("Due Mare's color panel is done.")).toBeInTheDocument();
    expect(within(panel).queryByText(/hungry/i)).not.toBeInTheDocument();
  });

  it('refreshes the horse queries after a vet visit so the horse page shows the new health', async () => {
    server.use(
      http.post(BOOK, () =>
        HttpResponse.json({
          success: true,
          data: {
            horse: {
              id: 1,
              name: 'Due Mare',
              lastVettedDate: '2026-10-27',
              colorGeneticsTested: false,
            },
            service: services[0],
            cost: 400,
            remainingMoney: 900,
          },
        })
      )
    );
    const user = userEvent.setup();
    const { queryClient } = renderPage();
    queryClient.setQueryData(['horses'], [{ id: 1 }]);
    queryClient.setQueryData(['horses', 1], { id: 1 });
    const check = await screen.findByTestId('service-box-health-check');
    await user.selectOptions(within(check).getByRole('combobox'), '1');
    await user.click(within(check).getByRole('button', { name: /vet horse/i }));
    await within(check).findByText('Due Mare is in Excellent health.');
    expect(queryClient.getQueryState(['horses'])?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(['horses', 1])?.isInvalidated).toBe(true);
  });

  it('greys the horse out after it is vetted, once the list is refreshed', async () => {
    let vetted = false;
    server.use(
      http.get(HORSES, () =>
        HttpResponse.json({
          success: true,
          data: horses.map((h) => (h.id === 1 && vetted ? { ...h, vetted: true } : h)),
        })
      ),
      http.post(BOOK, () => {
        vetted = true;
        return HttpResponse.json({
          success: true,
          data: {
            horse: {
              id: 1,
              name: 'Due Mare',
              lastVettedDate: '2026-10-26',
              colorGeneticsTested: false,
            },
            service: services[0],
            cost: 100,
            remainingMoney: 900,
          },
        });
      })
    );
    const user = userEvent.setup();
    renderPage();
    const check = await screen.findByTestId('service-box-health-check');
    await user.selectOptions(within(check).getByRole('combobox'), '1');
    await user.click(within(check).getByRole('button', { name: /vet horse/i }));
    await within(check).findByText('Due Mare is in Excellent health.');
    await screen.findByRole('option', { name: /Due Mare — already vetted/ });
    expect(within(check).getByRole('button', { name: /vet horse/i })).toBeDisabled();
  });

  it('tells the player when the server says the horse was already tested (409)', async () => {
    server.use(
      http.post(BOOK, () =>
        HttpResponse.json({ success: false, message: 'already' }, { status: 409 })
      )
    );
    const user = userEvent.setup();
    renderPage();
    const panel = await screen.findByTestId('service-box-genetic-testing');
    await user.selectOptions(within(panel).getByRole('combobox'), '1');
    await user.click(within(panel).getByRole('button', { name: /run panel/i }));
    expect(await within(panel).findByRole('alert')).toHaveTextContent(
      'That horse has already been tested.'
    );
  });
});

describe('VeterinarianPage when the fee moved since the page loaded (Equoria-6ylxn.1)', () => {
  beforeEach(() => stub());

  const priceChangedWords = 'The price changed. The button shows the new price.';

  /** Refuses any price but `now`, as the server does; records what each press sent. */
  function refuseUnlessShown(now: number, service: (typeof services)[number]) {
    const sent: unknown[] = [];
    server.use(
      http.post(BOOK, async ({ request }) => {
        const body = (await request.json()) as { price?: unknown };
        sent.push(body);
        if (body.price !== now) {
          return HttpResponse.json(
            {
              success: false,
              message: 'server words',
              data: { code: 'priceChanged', currentPrice: now },
            },
            { status: 409 }
          );
        }
        return HttpResponse.json({
          success: true,
          data: {
            horse: {
              id: 3,
              name: 'Tested Mare',
              lastVettedDate: '2026-12-24',
              colorGeneticsTested: true,
            },
            service,
            cost: now,
            remainingMoney: 900,
          },
        });
      })
    );
    return sent;
  }

  /** The horse re-read after the refusal: answers `how`, once the page has its first list. */
  function secondHorseRead(how: () => Promise<Response> | Response) {
    const reads = { count: 0 };
    server.use(
      http.get(HORSES, () => {
        reads.count += 1;
        return reads.count === 1 ? HttpResponse.json({ success: true, data: horses }) : how();
      })
    );
    return reads;
  }

  async function pressVetFor(horseId: string) {
    const user = userEvent.setup();
    renderPage();
    const check = await screen.findByTestId('service-box-health-check');
    const picker = within(check).getByRole('combobox') as HTMLSelectElement;
    const button = within(check).getByRole('button', { name: /vet horse/i });
    await user.selectOptions(picker, horseId);
    await user.click(button);
    return { user, check, picker, button };
  }

  it('says the price changed, shows the new fee, keeps the horse, and the next press sends it', async () => {
    const reads = secondHorseRead(() =>
      HttpResponse.json({
        success: true,
        data: horses.map((h) =>
          h.id === 3 ? { ...h, vetHealth: 'Good', healthCheckFee: 200 } : h
        ),
      })
    );
    const sent = refuseUnlessShown(200, services[0]);
    const { user, check, picker, button } = await pressVetFor('3');

    expect(await within(check).findByRole('alert')).toHaveTextContent(priceChangedWords);
    expect(within(check).getByRole('alert')).not.toHaveTextContent(/already been vetted/i);
    expect(await within(check).findByRole('option', { name: 'Tested Mare (Good)' })).toBeVisible();
    expect(reads.count).toBe(2);
    expect(button).toHaveTextContent('200');
    expect(picker.value).toBe('3');

    await user.click(button);
    expect(
      await within(check).findByText('Tested Mare is in Excellent health.')
    ).toBeInTheDocument();
    expect(sent).toEqual([
      { horseId: 3, serviceId: 'health-check', price: 100 },
      { horseId: 3, serviceId: 'health-check', price: 200 },
    ]);
  });

  it('a re-read that never answers leaves the new fee on a button that can be pressed', async () => {
    const reads = secondHorseRead(async () => {
      await delay('infinite');
      return HttpResponse.json({ success: true, data: horses });
    });
    refuseUnlessShown(200, services[0]);
    const { check, picker, button } = await pressVetFor('3');

    expect(await within(check).findByRole('alert')).toHaveTextContent(priceChangedWords);
    await waitFor(() => expect(reads.count).toBe(2));
    expect(button).toHaveTextContent('200');
    expect(button).toBeEnabled();
    expect(picker.value).toBe('3');
    expect(picker).toBeEnabled();
  });

  it('a re-read that fails keeps the boxes, the horse, the words and the new fee', async () => {
    const reads = secondHorseRead(() =>
      HttpResponse.json({ success: false, message: 'down' }, { status: 500 })
    );
    refuseUnlessShown(200, services[0]);
    const user = userEvent.setup();
    const { queryClient } = renderPage();
    const check = await screen.findByTestId('service-box-health-check');
    await user.selectOptions(within(check).getByRole('combobox'), '3');
    await user.click(within(check).getByRole('button', { name: /vet horse/i }));

    await waitFor(() => expect(queryClient.getQueryState(['vet', 'horses'])?.status).toBe('error'));
    expect(reads.count).toBe(2);
    const box = screen.getByTestId('service-box-health-check');
    expect(within(box).getByRole('alert')).toHaveTextContent(priceChangedWords);
    expect((within(box).getByRole('combobox') as HTMLSelectElement).value).toBe('3');
    expect(within(box).getByRole('button', { name: /vet horse/i })).toHaveTextContent('200');
    expect(screen.queryByText('Unable to Load Horses')).not.toBeInTheDocument();
  });

  it('the genetics panel sends its price and shows the new one after a refusal', async () => {
    let cost = 500;
    server.use(
      http.get(SERVICES, () =>
        HttpResponse.json({ success: true, data: [services[0], { ...services[1], cost }] })
      )
    );
    const sent = refuseUnlessShown(600, services[1]);
    const user = userEvent.setup();
    renderPage();
    const panel = await screen.findByTestId('service-box-genetic-testing');
    const picker = within(panel).getByRole('combobox') as HTMLSelectElement;
    const button = within(panel).getByRole('button', { name: /run panel/i });
    await user.selectOptions(picker, '1');
    cost = 600;
    await user.click(button);

    expect(await within(panel).findByRole('alert')).toHaveTextContent(priceChangedWords);
    expect(button).toHaveTextContent('600');
    expect(picker.value).toBe('1');
    expect(sent).toEqual([{ horseId: 1, serviceId: 'genetic-testing', price: 500 }]);
    // The health check box is untouched.
    const check = screen.getByTestId('service-box-health-check');
    expect(within(check).getByRole('button', { name: /vet horse/i })).toHaveTextContent('100');
  });

  it('a 409 that is not about the price still says the horse was already vetted', async () => {
    server.use(
      http.post(BOOK, () =>
        HttpResponse.json({ success: false, message: 'already', data: null }, { status: 409 })
      )
    );
    const { check } = await pressVetFor('3');
    expect(await within(check).findByRole('alert')).toHaveTextContent(
      'That horse has already been vetted.'
    );
  });
});

describe('VeterinarianPage honest async states', () => {
  it('shows an error with retry, not a loading dead-end, when the services fetch fails', async () => {
    stub({ servicesStatus: 500 });
    renderPage();
    expect(await screen.findByText('Unable to Load Services')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('shows an honest empty state when the clinic has no services', async () => {
    stub({ servicesBody: [] });
    renderPage();
    expect(await screen.findByText('The clinic is closed')).toBeInTheDocument();
  });

  it('shows an honest empty state when the player has no horses', async () => {
    stub({ horsesBody: [] });
    renderPage();
    expect(await screen.findByText('No horses to see')).toBeInTheDocument();
    expect(screen.queryByTestId('service-box-health-check')).not.toBeInTheDocument();
  });
});

describe('VeterinarianPage opens with the horse chosen (Equoria-7ho8q.6.3)', () => {
  beforeEach(() => stub());

  const picker = async (serviceId: string) =>
    within(await screen.findByTestId(`service-box-${serviceId}`)).getByRole(
      'combobox'
    ) as HTMLSelectElement;

  it('selects the horse named in the address in both boxes and books nothing', async () => {
    let posts = 0;
    server.use(
      http.post(BOOK, () => {
        posts += 1;
        return HttpResponse.json({ success: true, data: null });
      })
    );
    renderPage('/vet?horseId=1');
    expect((await picker('health-check')).value).toBe('1');
    expect((await picker('genetic-testing')).value).toBe('1');
    expect(screen.getByRole('button', { name: /vet horse/i })).toBeEnabled();
    expect(posts).toBe(0);
  });

  it('leaves a box empty when the service has nothing left to do for that horse', async () => {
    renderPage('/vet?horseId=2');
    expect((await picker('health-check')).value).toBe('');
    expect((await picker('genetic-testing')).value).toBe('2');
  });

  it('selects nothing for a horse that is not listed', async () => {
    renderPage('/vet?horseId=999');
    expect((await picker('health-check')).value).toBe('');
    expect((await picker('genetic-testing')).value).toBe('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('VeterinarianPage and a horse of 21 (Equoria-cludh)', () => {
  beforeEach(() => stub());

  it.each([
    ['health-check', /vet horse/i],
    ['genetic-testing', /run panel/i],
  ])('%s: says which horses the vet sees', async (serviceId, buttonName) => {
    server.use(
      http.post(BOOK, () =>
        HttpResponse.json(
          { success: false, code: 'horseRetired', message: 'server words', data: null },
          { status: 409 }
        )
      )
    );
    const user = userEvent.setup();
    renderPage();
    const box = await screen.findByTestId(`service-box-${serviceId}`);
    await user.selectOptions(within(box).getByRole('combobox'), '1');
    await user.click(within(box).getByRole('button', { name: buttonName }));
    expect(await within(box).findByRole('alert')).toHaveTextContent(
      /^The vet sees horses under 21, and mares in foal\.$/
    );
  });
});

describe('VeterinarianPage reads the horses again after every refusal (Equoria-pwx0m)', () => {
  beforeEach(() => stub());

  /** Refuses with `refusal`; the first read answers `first`, every later one `later`. */
  function refuseWith(refusal: object, first: unknown, later: () => Promise<Response> | Response) {
    const reads = { count: 0 };
    server.use(
      http.get(HORSES, () => {
        reads.count += 1;
        return reads.count === 1 ? HttpResponse.json({ success: true, data: first }) : later();
      }),
      http.post(BOOK, () =>
        HttpResponse.json({ success: false, message: 'server words', ...refusal }, { status: 409 })
      )
    );
    return reads;
  }

  async function pressVetForTestedMare() {
    const user = userEvent.setup();
    renderPage();
    const check = await screen.findByTestId('service-box-health-check');
    await user.selectOptions(within(check).getByRole('combobox'), '3');
    await user.click(within(check).getByRole('button', { name: /vet horse/i }));
    return check;
  }

  it('greys out a horse that was already vetted elsewhere and keeps the words', async () => {
    const reads = refuseWith({ data: null }, horses, () =>
      HttpResponse.json({
        success: true,
        data: horses.map((h) =>
          h.id === 3 ? { ...h, vetted: true, vetHealth: 'Excellent', healthCheckFee: null } : h
        ),
      })
    );
    const check = await pressVetForTestedMare();
    expect(
      await within(check).findByRole('option', { name: 'Tested Mare — already vetted' })
    ).toBeDisabled();
    expect(within(check).getByRole('alert')).toHaveTextContent(
      'That horse has already been vetted.'
    );
    expect(within(check).getByRole('button', { name: /vet horse/i })).toBeDisabled();
    expect(reads.count).toBe(2);
  });

  it('keeps the words above the empty page when she was the only horse', async () => {
    refuseWith({ code: 'horseRetired', data: null }, [horses[2]], () =>
      HttpResponse.json({ success: true, data: [] })
    );
    await pressVetForTestedMare();
    expect(await screen.findByText('No horses to see')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The vet sees horses under 21, and mares in foal.'
    );
  });

  it('shows no old health word beside the new fee while the list is read again', async () => {
    const reads = refuseWith(
      { data: { code: 'priceChanged', currentPrice: 200 } },
      horses,
      async () => {
        await delay('infinite');
        return HttpResponse.json({ success: true, data: horses });
      }
    );
    const check = await pressVetForTestedMare();
    await waitFor(() => expect(reads.count).toBe(2));
    expect(within(check).getByRole('button', { name: /vet horse/i })).toHaveTextContent('200');
    expect(within(check).getByRole('option', { name: /Tested Mare/ }).textContent).toBe(
      'Tested Mare'
    );
    // The other horses keep theirs.
    expect(within(check).getByRole('option', { name: 'Due Mare (Bad)' })).toBeInTheDocument();
  });
});

describe('VeterinarianPage takes one booking at a time (Equoria-pwx0m)', () => {
  beforeEach(() => stub());

  /** Holds every booking until `answer` is called; records what was sent. */
  function holdBookings() {
    const sent: unknown[] = [];
    let answer: (_response: Response) => void = () => {};
    const answered = new Promise<Response>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(BOOK, async ({ request }) => {
        sent.push(await request.json());
        return (await answered).clone();
      })
    );
    return { sent, answer: (response: Response) => answer(response) };
  }

  const refused = () =>
    HttpResponse.json({ success: false, message: 'already', data: null }, { status: 409 });

  it.each([
    ['health-check', 'genetic-testing', 'That horse has already been vetted.'],
    ['genetic-testing', 'health-check', 'That horse has already been tested.'],
  ])(
    'while %s runs, %s cannot be pressed and the refusal is shown',
    async (firstId, otherId, words) => {
      const { sent, answer } = holdBookings();
      const user = userEvent.setup();
      renderPage('/vet?horseId=1');
      const first = await screen.findByTestId(`service-box-${firstId}`);
      const firstButton = screen.getByTestId(`service-confirm-${firstId}`);
      const otherButton = screen.getByTestId(`service-confirm-${otherId}`);
      await user.click(firstButton);
      await waitFor(() => expect(sent).toHaveLength(1));

      expect(otherButton).toBeDisabled();
      // Only the booking that runs is shown as running.
      expect(firstButton).toHaveAttribute('aria-busy', 'true');
      expect(otherButton).not.toHaveAttribute('aria-busy');
      await user.click(otherButton);
      await user.click(firstButton);

      answer(refused());
      expect(await within(first).findByRole('alert')).toHaveTextContent(words);
      expect(sent).toHaveLength(1);
      expect(otherButton).toBeEnabled();
    }
  );

  it('the pressed button keeps the keyboard while it runs and after a refusal', async () => {
    const { sent, answer } = holdBookings();
    const user = userEvent.setup();
    renderPage('/vet?horseId=1');
    const button = await screen.findByTestId('service-confirm-health-check');
    button.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(sent).toHaveLength(1));

    // A browser takes the focus off a disabled button; jsdom does not, so both are checked.
    expect(button).not.toHaveAttribute('disabled');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    await user.keyboard('{Enter}');

    answer(refused());
    await screen.findByRole('alert');
    expect(button).toHaveFocus();
    expect(sent).toHaveLength(1);
  });
});
