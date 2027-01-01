/**
 * The Parade entry window for a horse whose groom is owed a fee (Equoria-rot84).
 * Real component and React Query hooks; the network boundary is MSW.
 */

import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import ParadeEntryDialog from '../ParadeEntryDialog';

const staticWords = 'A Parade horse needs a groom who is assigned and paid.';
const payWords =
  "Tobin Reed cannot work: this week's fee or an older one is owed. " +
  'They work again once every owed week is paid. Press Pay Groom on the Staff page.';

const paid = {
  horseId: 7,
  name: 'Starlight',
  alreadyEntered: false,
  eligible: true,
  code: null,
  reason: null,
  rider: { id: 70, name: 'Mara Quill' },
  groom: { id: 71, name: 'Tobin Reed' },
  decorations: [],
  glitterSprayOnRunNight: false,
};
const owed = { ...paid, eligible: false, code: 'groomRequired', reason: payWords };

describe('ParadeEntryDialog: a groom who is owed a fee (Equoria-rot84)', () => {
  it('after a refusal the row, the groom line and the red box name them and say to pay', async () => {
    let reads = 0;
    server.use(
      http.get('*/api/v1/competition/show/31/entry-options', () => {
        reads += 1;
        return HttpResponse.json({
          success: true,
          data: {
            show: {
              id: 31,
              name: 'Lantern Night Parade',
              showType: 'parade',
              discipline: 'Parade',
              entryFee: 250,
              closeDate: '2026-12-27T17:00:00.000Z',
              status: 'open',
              entryOpen: true,
              heldBy: 'game',
              decorationPlaces: 4,
            },
            horses: [reads === 1 ? paid : owed],
          },
        });
      }),
      http.get('*/api/v1/inventory', () =>
        HttpResponse.json({ success: true, data: { items: [], total: 0 } })
      ),
      http.post('*/api/v1/competition/enter', () =>
        HttpResponse.json(
          { success: false, code: 'groomRequired', message: 'server words' },
          { status: 400 }
        )
      )
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <MockAuthProvider>
          <ParadeEntryDialog showId={31} onClose={() => {}} />
        </MockAuthProvider>
      </QueryClientProvider>
    );

    fireEvent.click(await screen.findByTestId('parade-enter'));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(payWords));
    expect(screen.getByTestId('parade-horse-7')).toHaveTextContent(payWords);
    expect(screen.getByRole('region', { name: "Starlight's turnout" })).toHaveTextContent(
      'Groomed by Tobin Reed'
    );
    expect(screen.queryByText(staticWords)).not.toBeInTheDocument();
  });
});
