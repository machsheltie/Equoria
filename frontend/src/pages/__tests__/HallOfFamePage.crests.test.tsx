/**
 * Hall of Fame page: the owner's small crest (Equoria-rxkkf, owner ruling Q-DESK-566 A).
 *
 * Real page, hooks, api client and query cache; MSW only at the HTTP boundary, with the
 * server's real response shapes for the crest catalog and GET /crest-badges/hall-of-fame.
 */
import { describe, it, expect } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from '@/test/utils';
import { server } from '@/test/msw/server';
import { readyCatalog, storedCrest } from '@/components/crest/__tests__/crestFixture';
import HallOfFamePage from '../HallOfFamePage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const hall = {
  success: true,
  data: {
    rounds: [
      {
        roundId: 9,
        isRunoff: false,
        endsAt: '2026-11-09T05:00:00.000Z',
        myVoteCandidateId: null,
        nominees: [
          {
            candidateId: 31,
            horseId: 501,
            horseName: 'Old Lantern',
            breedName: 'Arabian',
            ownerName: 'stacey',
          },
          {
            candidateId: 32,
            horseId: 502,
            horseName: 'Silver Bough',
            breedName: null,
            ownerName: 'june',
          },
        ],
      },
    ],
    inductees: [
      {
        horseId: 601,
        horseName: 'Evening Star',
        breedName: 'Thoroughbred',
        ownerName: 'rowan',
        inductedAt: '2026-10-30T05:00:00.000Z',
      },
    ],
  },
};

function serve(catalogReady: boolean, crests: Record<string, unknown>) {
  const asked: string[] = [];
  server.use(
    http.get(`${base}/api/v1/hall-of-fame`, () => HttpResponse.json(hall)),
    http.get(`${base}/api/v1/crest/catalog`, () =>
      HttpResponse.json({
        success: true,
        message: 'Crest catalog',
        data: catalogReady ? readyCatalog : { assetRevision: 'test', ready: false },
      })
    ),
    http.get(`${base}/api/v1/crest-badges/hall-of-fame`, ({ request }) => {
      asked.push(new URL(request.url).pathname);
      return HttpResponse.json({ success: true, message: 'Crests retrieved', data: { crests } });
    })
  );
  return asked;
}

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/hall-of-fame']}>
        <HallOfFamePage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Hall of Fame page: small crests (Equoria-rxkkf)', () => {
  it('shows the owner crest beside a nominee and an inductee, and none beside a player without one', async () => {
    serve(true, {
      '501': { ownerName: 'stacey', crest: storedCrest },
      '502': { ownerName: 'june', crest: null },
      '601': { ownerName: 'rowan', crest: storedCrest },
    });
    renderPage();

    const nominee = await screen.findByTestId('hof-nominee-501');
    expect(await within(nominee).findByTestId('crest-badge')).toBeInTheDocument();
    expect(within(nominee).getByText(/owned by stacey/i)).toBeInTheDocument();
    expect(within(screen.getByTestId('hof-nominee-502')).queryByTestId('crest-badge')).toBeNull();
    expect(
      await within(screen.getByTestId('hof-inductee-601')).findByTestId('crest-badge')
    ).toBeInTheDocument();
  });

  it('draws no crest when the owner changed between the two reads (name differs)', async () => {
    const asked = serve(true, { '501': { ownerName: 'someone-else', crest: storedCrest } });
    renderPage();

    await screen.findByTestId('hof-nominee-501');
    await screen.findByTestId('hof-inductee-601');
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(screen.queryByTestId('crest-badge')).toBeNull();
  });

  it('asks for no crests and shows none while the crests are not open', async () => {
    const asked = serve(false, { '501': { ownerName: 'stacey', crest: storedCrest } });
    renderPage();

    await screen.findByTestId('hof-nominee-501');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(asked).toEqual([]);
    expect(screen.queryByTestId('crest-badge')).toBeNull();
  });
});
