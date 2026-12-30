/**
 * VeterinarianPage — confirmation wording after a vet visit for hungry vs well-fed horses
 * (owner ruling Q-DESK-1194 Choice A, Equoria-a35kp).
 *
 * Old contract (Equoria-7oij7): after a health check, a horse with Fair or Bad hunger showed
 * both "<name> is in Excellent health." and "<name> is hungry. Feed it to bring its health up."
 *
 * New ruling (Q-DESK-1194): after a health check, a horse whose hunger (feedHealth) is Fair
 * or Bad reads "The vet has treated <name>, but it is hungry. Feed it to bring its health up."
 * without saying "Excellent health"; Good and Very Good read "<name> is in Excellent health."
 * as before; the genetics panel wording is untouched even when hungry.
 *
 * Real page, real hooks, real apiClient; the HTTP boundary is stubbed by MSW.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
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
];

function stub() {
  server.use(
    http.get(SERVICES, () => HttpResponse.json({ success: true, data: services })),
    http.get(HORSES, () => HttpResponse.json({ success: true, data: horses }))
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

describe('VeterinarianPage hungry-horse confirmation wording (Q-DESK-1194, Equoria-a35kp)', () => {
  beforeEach(() => stub());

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
});
