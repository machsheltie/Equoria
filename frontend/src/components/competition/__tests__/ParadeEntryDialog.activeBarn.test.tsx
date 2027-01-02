/**
 * The Parade entry window keeps to the Active barn (Equoria-j9oj3, BF-03).
 *
 * GET /competition/show/:showId/entry-options marks each horse `offered`: only
 * the horses of the Active barn while there is one. The window lists and
 * pre-chooses those alone, and says so when the Active barn holds none.
 *
 * Real component and React Query hooks; the network boundary is MSW on the
 * real route shapes.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import ParadeEntryDialog from '../ParadeEntryDialog';

const showId = 31;

const parade = {
  id: showId,
  name: 'Lantern Night Parade',
  showType: 'parade',
  discipline: 'Parade',
  entryFee: 250,
  closeDate: '2026-12-31T17:00:00.000Z',
  status: 'open',
  entryOpen: true,
  heldBy: 'game',
  decorationPlaces: 4,
};

function horse(horseId: number, name: string, offered?: boolean) {
  return {
    horseId,
    name,
    ...(offered === undefined ? {} : { offered }),
    alreadyEntered: false,
    eligible: true,
    code: null,
    reason: null,
    rider: { id: horseId * 10, name: 'Mara Quill' },
    groom: { id: horseId * 10 + 1, name: 'Tobin Reed' },
    decorations: [],
    glitterSprayOnRunNight: false,
  };
}

const meadowBarn = { id: 4, name: 'Meadow Barn', isActive: true, horses: [{ id: 8 }] };

/** Stub the dialog's three reads. */
function stubReads(horses: ReturnType<typeof horse>[], barns: unknown[] = []) {
  server.use(
    http.get(`*/api/v1/competition/show/${showId}/entry-options`, () =>
      HttpResponse.json({ success: true, data: { show: parade, horses } })
    ),
    http.get('*/api/v1/inventory', () =>
      HttpResponse.json({ success: true, data: { items: [], total: 0 } })
    ),
    http.get('*/api/v1/custom-barns', () =>
      HttpResponse.json({ success: true, data: { slots: barns.length, barns, horses: [] } })
    )
  );
}

function renderDialog() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider>
        <ParadeEntryDialog showId={showId} onClose={() => {}} />
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

const radioOf = (horseId: number) =>
  within(screen.getByTestId(`parade-horse-${horseId}`)).getByRole('radio');

describe('ParadeEntryDialog: the Active barn (BF-03)', () => {
  it('lists and pre-chooses only the horses the entry window offers', async () => {
    stubReads([horse(7, 'Starlight', false), horse(8, 'Comet', true)], [meadowBarn]);
    renderDialog();

    expect(await screen.findByTestId('parade-horse-8')).toHaveTextContent('Comet');
    expect(radioOf(8)).toBeChecked();
    expect(screen.queryByTestId('parade-horse-7')).not.toBeInTheDocument();
    expect(screen.queryByText('Starlight')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: "Comet's turnout" })).toBeInTheDocument();
  });

  it('names the Active barn when it has no horses to enter', async () => {
    stubReads([horse(7, 'Starlight', false)], [{ ...meadowBarn, horses: [] }]);
    renderDialog();

    expect(
      await screen.findByText('Your Active barn, Meadow Barn, has no horses to enter.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByText(/You have no horses to bring/)).not.toBeInTheDocument();
    expect(screen.getByTestId('parade-enter')).toBeDisabled();
  });

  it('with no Active barn lists every horse, as before', async () => {
    stubReads([horse(7, 'Starlight', true), horse(8, 'Comet')]);
    renderDialog();

    expect(await screen.findByTestId('parade-horse-7')).toBeInTheDocument();
    expect(screen.getByTestId('parade-horse-8')).toBeInTheDocument();
    expect(radioOf(7)).toBeChecked();
  });

  it('a player with no horses at all reads the same line as before', async () => {
    stubReads([], [meadowBarn]);
    renderDialog();

    expect(
      await screen.findByText('You have no horses to bring to this Parade.')
    ).toBeInTheDocument();
    expect(screen.queryByText(/Your Active barn/)).not.toBeInTheDocument();
  });
});

describe('ParadeEntryDialog lettering (Equoria-3yjf3)', () => {
  it('sets the window title as an ordinary dialog title, not a ceremonial one', async () => {
    stubReads([horse(7, 'Starlight', true)]);
    renderDialog();
    await screen.findByTestId('parade-horse-7');
    const title = screen.getByRole('heading', { level: 2 });

    expect(title).toHaveAttribute('data-title-variant', 'functional');
    expect(title).not.toHaveClass('type-ceremonial-title');
  });

  it('sets a horse name in the choice list in everyday lettering', async () => {
    stubReads([horse(7, 'Starlight', true)]);
    renderDialog();
    const row = await screen.findByTestId('parade-horse-7');

    expect(within(row).getByText('Starlight')).toHaveClass('parade-entry__horse-name');
    const srcDir = path.resolve(__dirname, '../../..');
    const css = readFileSync(path.join(srcDir, 'styles/paradeProgram.css'), 'utf8');
    const rule = /^\.parade-entry__horse-name \{([^}]*)\}/m.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/font-family: var\(--font-body\);/);
  });
});
