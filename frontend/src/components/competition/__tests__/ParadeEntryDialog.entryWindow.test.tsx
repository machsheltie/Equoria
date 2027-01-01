/**
 * A Parade that is not taking entries says so in the Parade entry window (Equoria-z3xhx).
 *
 * Real component and React Query hooks; the network boundary is MSW on the
 * real route shapes.
 */

import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import ParadeEntryDialog from '../ParadeEntryDialog';

const showId = 31;
const refusals = [
  ['showNotOpenYet', 'This show is not open for entries yet'],
  ['showUndated', 'This show has no closing date and is not taking entries'],
];

/** The dialog's reads. With a refusal, the show takes no entries and the horse carries it. */
function stubReads(refusal: { code: string; reason: string } | null) {
  const show = {
    id: showId,
    name: 'Lantern Night Parade',
    showType: 'parade',
    discipline: 'Parade',
    entryFee: 250,
    closeDate: '2026-12-31T17:00:00.000Z',
    status: 'open',
    entryOpen: refusal === null,
    heldBy: 'game',
    decorationPlaces: 4,
  };
  const starlight = {
    horseId: 7,
    name: 'Starlight',
    offered: true,
    alreadyEntered: false,
    eligible: refusal === null,
    code: refusal?.code ?? null,
    reason: refusal?.reason ?? null,
    rider: { id: 70, name: 'Mara Quill' },
    groom: { id: 71, name: 'Tobin Reed' },
    decorations: [],
    glitterSprayOnRunNight: false,
  };
  server.use(
    http.get(`*/api/v1/competition/show/${showId}/entry-options`, () =>
      HttpResponse.json({ success: true, data: { show, horses: [starlight] } })
    ),
    http.get('*/api/v1/inventory', () =>
      HttpResponse.json({ success: true, data: { items: [], total: 0 } })
    )
  );
}

function renderDialog() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <ParadeEntryDialog showId={showId} onClose={() => {}} />
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

describe('ParadeEntryDialog: a Parade that takes no entries now', () => {
  it.each(refusals)('offers no entry and says why: %s', async (code, reason) => {
    stubReads({ code, reason });
    renderDialog();

    expect(await screen.findByTestId('parade-horse-7')).toHaveTextContent(reason);
    expect(screen.getByTestId('parade-enter')).toBeDisabled();
  });

  it.each(refusals)('says why when the server refuses the entry: %s', async (code, text) => {
    stubReads(null);
    server.use(
      http.post('*/api/v1/competition/enter', () =>
        HttpResponse.json({ success: false, code, message: 'RAW-SERVER-TEXT' }, { status: 409 })
      )
    );
    renderDialog();

    const enter = await screen.findByTestId('parade-enter');
    await waitFor(() => expect(enter).toBeEnabled());
    fireEvent.click(enter);

    expect(await screen.findByRole('alert')).toHaveTextContent(text);
    expect(screen.queryByTestId('parade-entered')).not.toBeInTheDocument();
  });
});
