/**
 * Conformation pages show the entry fee — Equoria-wgfbf (follow-up of
 * Equoria-mwjst).
 *
 * Since Equoria-mwjst, entering a conformation show debits the show's
 * configured entry fee (owner ruling 2026-10-05: same as regular shows). Owner
 * ruling 2026-10-06: "Each page should show the entry fee." The regular-show
 * card, detail modal and entry confirmation already do; the conformation show
 * list and its entry dialog showed no price at all, so a player could be
 * charged without seeing one.
 *
 * In the entry dialog the fee is on the button that takes it, with no separate fee
 * line and no confirm step (owner ruling 2026-10-26, Equoria-cjz1j.2).
 *
 * Boundary-level: real components and React Query hooks, the network stubbed
 * with MSW — the fee rendered must be the server's `entryFee`, never a constant.
 */

import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import ConformationShowsPanel from '../ConformationShowsPanel';
import ConformationEntryModal from '../ConformationEntryModal';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const paidShow = {
  id: 101,
  name: 'Moonlit Conformation Classic',
  discipline: 'Conformation',
  date: '2026-10-12T00:00:00Z',
  entryFee: 250,
  prizePool: 0,
  status: 'open',
  showType: 'conformation',
};
const freeShow = { ...paidShow, id: 102, name: 'Lantern Yard Halter Show', entryFee: 0 };

/** The dialog's eligibility read for the entered horse, as the backend shapes it. */
function stubEligibleHorse(horseId: number) {
  server.use(
    http.get(`${base}/api/v1/competition/conformation/eligibility/${horseId}`, () =>
      HttpResponse.json({
        success: true,
        data: {
          horseId,
          horseName: 'Starlight',
          eligible: true,
          errors: [],
          warnings: [],
          ageClass: 'Mature',
          groomAssigned: true,
        },
      })
    )
  );
}

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>{ui}</MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('conformation pages show the entry fee (Equoria-wgfbf)', () => {
  it('each open conformation show in the list shows its entry fee from the server', async () => {
    server.use(
      http.get(`${base}/api/v1/competition`, () =>
        HttpResponse.json({ success: true, data: [paidShow, freeShow] })
      )
    );

    renderWithProviders(<ConformationShowsPanel />);

    const paidRow = await screen.findByTestId(`conformation-show-row-${paidShow.id}`);
    expect(within(paidRow).getByTestId(`conformation-show-fee-${paidShow.id}`)).toHaveTextContent(
      /Entry:\s*250/
    );
    const freeRow = screen.getByTestId(`conformation-show-row-${freeShow.id}`);
    expect(within(freeRow).getByTestId(`conformation-show-fee-${freeShow.id}`)).toHaveTextContent(
      /Entry:\s*Free/
    );
  });

  it('the entry button carries the fee the player is about to pay, and nothing else asks', async () => {
    stubEligibleHorse(7);
    renderWithProviders(
      <ConformationEntryModal
        isOpen={true}
        onClose={() => {}}
        show={{ id: paidShow.id, name: paidShow.name, entryFee: paidShow.entryFee }}
        horse={{ id: 7, name: 'Starlight', sex: 'Mare' }}
      />
    );

    expect(await screen.findByTestId('conformation-entry-submit')).toHaveTextContent(
      /^Enter for 250 EQ$/
    );
    expect(screen.queryByText(/entry fee|confirm/i)).not.toBeInTheDocument();
  });

  it('a free conformation show says so on the entry button', async () => {
    stubEligibleHorse(7);
    renderWithProviders(
      <ConformationEntryModal
        isOpen={true}
        onClose={() => {}}
        show={{ id: freeShow.id, name: freeShow.name, entryFee: freeShow.entryFee }}
        horse={{ id: 7, name: 'Starlight', sex: 'Mare' }}
      />
    );

    expect(await screen.findByTestId('conformation-entry-submit')).toHaveTextContent(
      /^Enter for free$/
    );
  });

  describe('pressing the button', () => {
    const show = { id: paidShow.id, name: paidShow.name, entryFee: 100 };

    async function openReadyDialog(onClose: () => void) {
      stubEligibleHorse(7);
      server.use(
        http.get(`${base}/api/v1/grooms/user/:userId`, () =>
          HttpResponse.json({
            success: true,
            data: [{ id: 3, name: 'Mara Quill', personality: 'gentle', starLevel: 2 }],
          })
        )
      );
      const user = userEvent.setup();
      renderWithProviders(
        <ConformationEntryModal
          isOpen={true}
          onClose={onClose}
          show={show}
          horse={{ id: 7, name: 'Starlight', sex: 'Mare' }}
        />
      );
      await screen.findByRole('option', { name: /mara quill/i });
      await user.selectOptions(screen.getByTestId('conformation-groom-select'), '3');
      await waitFor(() => expect(screen.getByTestId('conformation-entry-submit')).toBeEnabled());
      return user;
    }

    it('a double click sends one entry', async () => {
      let sent = 0;
      let closed = 0;
      server.use(
        http.post(`${base}/api/v1/competition/conformation/enter`, async () => {
          sent += 1;
          await new Promise((resolve) => setTimeout(resolve, 50));
          return HttpResponse.json(
            { success: true, data: { entryId: 1, horseId: 7, showId: show.id, feePaid: 100 } },
            { status: 201 }
          );
        })
      );
      const user = await openReadyDialog(() => {
        closed += 1;
      });

      const button = screen.getByTestId('conformation-entry-submit');
      // Two clicks in the same moment, before React can redraw the button as busy.
      button.click();
      button.click();
      await user.click(button);

      await waitFor(() => expect(closed).toBe(1));
      expect(sent).toBe(1);
    });

    it('says plainly that the EQ does not cover the fee, and can be pressed again', async () => {
      server.use(
        http.post(`${base}/api/v1/competition/conformation/enter`, () =>
          HttpResponse.json(
            { success: false, message: 'Insufficient funds for entry fee' },
            { status: 402 }
          )
        )
      );
      const user = await openReadyDialog(() => undefined);

      await user.click(screen.getByTestId('conformation-entry-submit'));

      expect(await screen.findByRole('alert')).toHaveTextContent(
        "You don't have enough EQ for this entry fee."
      );
      await waitFor(() => expect(screen.getByTestId('conformation-entry-submit')).toBeEnabled());
    });
  });
});
