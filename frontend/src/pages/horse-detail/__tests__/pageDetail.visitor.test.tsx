/**
 * Another player's horse opens the SAME horse page, read-only (owner ruling
 * q205; owner, 2026-10-28: "It has ZERO reason to have that archway cutout in
 * place of a horse's normal image. It should still be formatted like the
 * original horse page. And it still needs all of the normal sections that a
 * player should be allowed to view.").
 *
 * Old contract, replaced by that ruling: a separate visitor composition with an
 * arch-shaped portrait (HorseVisitorView, e017dfe61). Now: the owner page's
 * profile card with the horse's normal image, and the tabs Overview,
 * Disciplines, Genetics, Conformation, Gaits, Show Results, Pedigree, Progeny and
 * Stud / Sale, all fed by GET /horses/:id/visit. No owner controls; the
 * visitor's own actions (breed to a stallion at stud, answer a request, buy a
 * listed horse) sit in Stud / Sale. Never a hidden trait name or the genotype.
 *
 * The real HorseDetailPage at /horses/:id: the owner-only read answers 404 for
 * another player's horse. MSW at the HTTP boundary only.
 */

import React from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import { gameDayIndex } from '@/lib/gameTime';
import HorseDetailPage from '@/pages/HorseDetailPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const visit = {
  id: 99,
  name: 'Moonrise Sonata',
  breed: 'Friesian',
  breedId: 4,
  sex: 'Stallion',
  age: 7,
  colorName: 'Black',
  shade: 'dark',
  imageUrl: null,
  stats: {
    precision: 70,
    strength: 77,
    speed: 74,
    agility: 69,
    intelligence: 77,
    stamina: 81,
    balance: 65,
    flexibility: 58,
    obedience: 66,
    focus: 71,
  },
  temperament: 'Willing',
  dateOfBirth: '2026-09-01T00:00:00.000Z',
  revealedTraits: { positive: ['evenTempered'], negative: [] },
  traitDiscovery: {
    positive: [
      { key: 'evenTempered', label: 'Even Tempered', type: 'positive', description: null },
    ],
    negative: [],
    dormant: [{ key: 'fearful', label: 'Fearful', type: 'negative', description: null }],
    hiddenCount: 2,
  },
  showRecord: { wins: 2, secondPlaces: 1, thirdPlaces: 1, winnings: 1300, points: 2350 },
  careTeam: {
    trainer: { name: 'Alice Thornton', starLevel: 'advanced' },
    groom: null,
    rider: null,
  },
  displayedHealth: 'Good',
  feedHealth: 'Good',
  bondScore: 40,
  disciplineScores: { Dressage: 12 },
  conformation: { head: 70, neck: 72, overallConformation: 66 },
  gaitScores: { walk: 60, trot: 62, canter: 64, gallop: 66, gaiting: null },
  currentTitle: null,
  titlePoints: 0,
  breedingValueBoost: 0,
  offspring: [{ id: 120, name: 'Little Sonata' }],
  sire: { id: 50, name: 'Midnight Ledger' },
  dam: null,
  owner: { username: 'Alder Hollow' },
  isOwn: false,
  stud: { mode: 'private', fee: 500 },
  forSale: false,
  salePrice: null,
};

function serve(visitBody: unknown, visitStatus = 200) {
  server.use(
    http.get(`${base}/api/v1/horses/:id`, () =>
      HttpResponse.json(
        { success: false, message: 'Horse not found', status: 'fail' },
        { status: 404 }
      )
    ),
    http.get(`${base}/api/v1/horses/:id/visit`, () =>
      HttpResponse.json(visitBody, { status: visitStatus })
    )
  );
}

function renderAt(
  path: string,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
) {
  return render(
    <QueryClientProvider client={client}>
      <MockAuthProvider userOverrides={{ money: 5000 }}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/horses/:id" element={<HorseDetailPage />} />
          </Routes>
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
}

async function openTab(name: string) {
  await userEvent.click(screen.getByRole('tab', { name }));
}

describe('the horse page in visitor mode is the owner page, read-only', () => {
  it('has the normal profile card and image, the visitor tabs only, and no owner controls', async () => {
    serve({ success: true, data: visit });
    renderAt('/horses/99');

    expect(await screen.findByRole('heading', { name: 'Moonrise Sonata' })).toBeInTheDocument();
    // The normal horse image in the normal place, not the arch cutout.
    expect(screen.getByRole('img', { name: 'Moonrise Sonata' })).toBeInTheDocument();
    expect(document.querySelector('.stud-visit__portrait')).toBeNull();
    expect(screen.getByTestId('record-placings')).toHaveTextContent('2/1/1');
    expect(screen.getByTestId('horse-owner-line')).toHaveTextContent('Owned by Alder Hollow');

    const tabNames = screen.getAllByRole('tab').map((tab) => tab.textContent?.trim());
    expect(tabNames).toEqual([
      'Overview',
      'Disciplines',
      'Genetics',
      'Conformation',
      'Gaits',
      'Show Results',
      'Pedigree',
      'Progeny',
      'Stud / Sale',
    ]);

    expect(screen.queryByRole('button', { name: /Train This Horse/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Enter Competition/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit horse name/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Groom/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Assign/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'View Parents' })).toBeInTheDocument();
  });

  it('Overview reads the horse details and care team from the visit', async () => {
    serve({ success: true, data: visit });
    renderAt('/horses/99');

    expect(await screen.findByTestId('horse-detail-color')).toHaveTextContent(/^Dark Black$/);
    expect(screen.getByTestId('horse-detail-breed')).toHaveTextContent('Friesian');
    expect(screen.getByTestId('horse-temperament-value')).toHaveTextContent('Willing');
    expect(screen.getByTestId('care-team-trainer')).toHaveTextContent('Alice Thornton');
    expect(screen.getByTestId('care-team-groom')).toHaveTextContent('No groom assigned.');
  });

  it("Overview shows the visited horse's marking words in the Markings row (Equoria-bj9pb)", async () => {
    serve({
      success: true,
      data: {
        ...visit,
        advancedMarkings: { sparseManeTailPresent: true },
        modifiers: { isFlaxen: true, isSooty: true },
      },
    });
    renderAt('/horses/99');

    const row = within(await screen.findByTestId('horse-detail-markings'));
    expect(row.getByTestId('markings-modifier-isFlaxen')).toHaveTextContent('Flaxen');
    expect(row.getByTestId('markings-modifier-isSooty')).toHaveTextContent('Sooty');
    expect(row.getByTestId('markings-advanced-sparseManeTailPresent')).toHaveTextContent(
      'Sparse mane and tail'
    );
    expect(row.queryByTestId('markings-modifier-isRabicano')).not.toBeInTheDocument();
    expect(row.queryByTestId('markings-advanced-frostPresent')).not.toBeInTheDocument();
    expect(row.queryByTestId('markings-not-recorded')).not.toBeInTheDocument();
  });

  it('does not request the owner-only development record when visiting a foal', async () => {
    const born = new Date((gameDayIndex(new Date()) - 4) * 86_400_000).toISOString();
    serve({ success: true, data: { ...visit, age: 0, dateOfBirth: born } });
    let developmentReads = 0;
    server.use(
      http.get(`${base}/api/v1/foals/${visit.id}/development`, () => {
        developmentReads += 1;
        return HttpResponse.json({ success: false, message: 'Foal not found' }, { status: 404 });
      })
    );
    renderAt('/horses/99');

    expect(await screen.findByTestId('horse-age')).toHaveTextContent('4 days old');
    expect(screen.getByRole('meter', { name: 'Bond' })).toHaveAttribute('aria-valuenow', '40');
    expect(screen.queryByRole('region', { name: 'Foal Development' })).not.toBeInTheDocument();
    expect(developmentReads).toBe(0);
  });

  it('Genetics shows trait chips with hidden traits as a count, and no colour genotype', async () => {
    serve({ success: true, data: visit });
    renderAt('/horses/99');
    await screen.findByRole('heading', { name: 'Moonrise Sonata' });
    await openTab('Genetics');

    expect(await screen.findByRole('button', { name: 'Even Tempered' })).toBeInTheDocument();
    expect(screen.getAllByTestId('trait-chip-hidden')).toHaveLength(2);
    expect(screen.getByTestId('trait-chip-inactive')).toHaveTextContent('Fearful');
    expect(screen.queryByText(/Genetic Testing/i)).not.toBeInTheDocument();
  });

  // Equoria-w4bvy: the visit names hidden traits for the game owner only.
  it("Genetics names hidden traits on Hidden chips when the visit carries them (the game owner's view)", async () => {
    serve({
      success: true,
      data: {
        ...visit,
        traitDiscovery: {
          ...visit.traitDiscovery,
          hidden: [
            { key: 'eagerLearner', label: 'Eager Learner', type: 'positive', description: null },
          ],
        },
      },
    });
    renderAt('/horses/99');
    await screen.findByRole('heading', { name: 'Moonrise Sonata' });
    await openTab('Genetics');

    expect(await screen.findByRole('button', { name: 'Even Tempered' })).toBeInTheDocument();
    const named = screen.getByTestId('trait-chip-hidden-named');
    expect(named).toHaveTextContent('Eager Learner');
    expect(named).toHaveTextContent('Hidden');
    // Two hidden in all, one named: one unnamed Hidden chip remains.
    expect(screen.getAllByTestId('trait-chip-hidden')).toHaveLength(1);
    expect(screen.queryByText(/eagerLearner/)).not.toBeInTheDocument();
  });

  it('Overview names a white pattern that shows on the visited horse (Q-DESK-1088 A)', async () => {
    serve({ success: true, data: { ...visit, whitePattern: 'Sabino' } });
    renderAt('/horses/99');
    expect(await screen.findByTestId('horse-detail-color')).toHaveTextContent(
      /^Dark Black Sabino$/
    );
  });

  it('Conformation, Gaits and Pedigree render from the visit', async () => {
    serve({ success: true, data: visit });
    // Owner ruling BF-05-06 (Equoria-kvaii): the Pedigree tab is now the
    // five-generation Royal Studbook, read from the public
    // GET /horses/:id/pedigree for owner and visitor alike. Old contract: the
    // sire link came from the visit's own `sire`. The tree here is the visit's
    // parentage (sire Midnight Ledger, no dam), so the assertions are unchanged.
    server.use(
      http.get(`${base}/api/v1/horses/:id/pedigree`, () =>
        HttpResponse.json({
          success: true,
          data: {
            id: 99,
            name: 'Moonrise Sonata',
            sex: 'Stallion',
            breed: 'Friesian',
            colorName: 'Black',
            shade: 'dark',
            dateOfBirth: '2019-09-01T00:00:00.000Z',
            imageUrl: null,
            title: null,
            hallOfFame: false,
            sire: {
              id: 50,
              name: 'Midnight Ledger',
              sex: 'Stallion',
              breed: 'Friesian',
              colorName: 'Black',
              shade: null,
              dateOfBirth: '2012-04-01T00:00:00.000Z',
              imageUrl: null,
              title: null,
              hallOfFame: false,
              sire: null,
              dam: null,
            },
            dam: null,
          },
        })
      )
    );
    renderAt('/horses/99');
    await screen.findByRole('heading', { name: 'Moonrise Sonata' });

    await openTab('Conformation');
    expect(await screen.findByTestId('conformation-tab')).toBeInTheDocument();
    expect(screen.getByTestId('conformation-score-card-head')).toHaveTextContent('70');

    await openTab('Gaits');
    expect(await screen.findByTestId('gait-walk-score')).toHaveTextContent('60');

    // Old contract: the foal Little Sonata was linked here too (Equoria-oey96.55,
    // 2026-10-23). New: foals live solely on the Progeny tab (Q-DESK-464 A,
    // 2026-12-07, Equoria-vdsgk.3); the next test finds her there.
    await openTab('Pedigree');
    expect(within(await screen.findByTestId('pedigree-sire')).getByRole('link')).toHaveAttribute(
      'href',
      '/horses/50'
    );
  });

  it('Progeny shows the visited stallion’s foals as profile links', async () => {
    serve({
      success: true,
      data: { ...visit, offspring: [...visit.offspring, { id: 121, name: 'Night Chorus' }] },
    });
    renderAt('/horses/99');
    await screen.findByRole('heading', { name: 'Moonrise Sonata' });
    await openTab('Progeny');

    const panel = within(screen.getByRole('tabpanel', { name: 'Progeny' }));
    expect(panel.getByRole('link', { name: 'Little Sonata' })).toHaveAttribute(
      'href',
      '/horses/120'
    );
    expect(panel.getByRole('link', { name: 'Night Chorus' })).toHaveAttribute(
      'href',
      '/horses/121'
    );
  });

  it('replaces the owner-only Health & Vet tab with the mare’s Progeny links', async () => {
    server.use(
      http.get(`${base}/api/v1/horses/99`, () =>
        // The owner read sends the row shape: breed relation and flat stat
        // columns, no nested stats (Equoria-yzmos).
        HttpResponse.json({
          success: true,
          data: {
            ...visit,
            ...visit.stats,
            stats: undefined,
            breed: { id: visit.breedId, name: visit.breed },
            sex: 'Mare',
          },
        })
      ),
      http.get(`${base}/api/v1/horses/99/overview`, () =>
        HttpResponse.json({
          success: true,
          data: { showRecord: visit.showRecord, careTeam: visit.careTeam },
        })
      ),
      http.get(`${base}/api/v1/horses/99/offspring`, () =>
        HttpResponse.json({ success: true, data: [{ id: 202, name: 'Evening Echo' }] })
      )
    );
    renderAt('/horses/99');
    await screen.findByRole('heading', { name: 'Moonrise Sonata' });

    expect(screen.getByTestId('health-badge')).toHaveTextContent('Good');
    expect(screen.queryByRole('tab', { name: 'Health & Vet' })).not.toBeInTheDocument();
    await openTab('Progeny');
    const panel = within(screen.getByRole('tabpanel', { name: 'Progeny' }));
    expect(await panel.findByRole('link', { name: 'Evening Echo' })).toHaveAttribute(
      'href',
      '/horses/202'
    );
  });

  it('Show Results pages through the visit ledger', async () => {
    serve({ success: true, data: visit });
    server.use(
      http.get(`${base}/api/v1/horses/:id/visit/show-results`, () =>
        HttpResponse.json({
          success: true,
          data: [
            {
              showId: 7,
              showName: 'Halcyon Downs Classic',
              competitionType: { showType: 'ridden', discipline: 'Dressage' },
              status: 'completed',
              date: '2026-10-01T10:00:00.000Z',
              placement: 2,
              horsePointsAwarded: 30,
              winnings: 100,
              statGain: null,
              conformationAward: null,
            },
          ],
          pagination: {
            currentPage: 1,
            totalPages: 1,
            totalRecords: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        })
      )
    );
    renderAt('/horses/99');
    await screen.findByRole('heading', { name: 'Moonrise Sonata' });
    await openTab('Show Results');

    expect(await screen.findByText('Halcyon Downs Classic')).toBeInTheDocument();
  });

  it('Stud / Sale carries the stud plaque and Breed button, and no owner stud or sale controls', async () => {
    serve({ success: true, data: visit });
    renderAt('/horses/99');
    await screen.findByRole('heading', { name: 'Moonrise Sonata' });
    await openTab('Stud / Sale');

    expect(await screen.findByRole('heading', { name: /Standing at stud/ })).toBeInTheDocument();
    expect(screen.getByText('Private Stud')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Breed to Moonrise Sonata (500 EQ)' })).toBeEnabled();
    expect(screen.queryByRole('radiogroup', { name: 'Stud standing' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('sale-listing-btn')).not.toBeInTheDocument();
  });

  it('a horse for sale carries a one-click Buy button with its price', async () => {
    serve({
      success: true,
      data: { ...visit, sex: 'Mare', stud: null, forSale: true, salePrice: 4200 },
    });
    renderAt('/horses/99');
    await screen.findByRole('heading', { name: 'Moonrise Sonata' });
    await openTab('Stud / Sale');

    expect(
      await screen.findByRole('button', { name: 'Buy Moonrise Sonata (4,200 EQ)' })
    ).toBeEnabled();
    expect(screen.queryByRole('heading', { name: /Standing at stud/ })).not.toBeInTheDocument();
  });

  it('a horse that got another shade meanwhile is refused, shown as it is and sold on the next click (Equoria-li9s4.5)', async () => {
    let horse = {
      ...visit,
      sex: 'Mare',
      stud: null,
      forSale: true,
      salePrice: 4200,
      colorName: 'Golden Bay',
      imageUrl: '/images/breeds/morgan/goldenbay.webp',
    };
    const sent: unknown[] = [];
    serve({});
    server.use(
      http.get(`${base}/api/v1/horses/:id/visit`, () =>
        HttpResponse.json({ success: true, data: horse })
      ),
      http.post(`${base}/api/v1/marketplace/buy/:id`, async ({ request }) => {
        const body = (await request.json()) as { color?: string };
        sent.push(body);
        return body.color === horse.colorName
          ? HttpResponse.json({ success: true, data: { horseName: horse.name, newBalance: 800 } })
          : HttpResponse.json(
              { success: false, message: 'Server words', code: 'colorChanged' },
              { status: 409 }
            );
      })
    );
    renderAt('/horses/99');
    await screen.findByRole('heading', { name: 'Moonrise Sonata' });
    await openTab('Stud / Sale');
    const buy = await screen.findByRole('button', { name: 'Buy Moonrise Sonata (4,200 EQ)' });
    horse = {
      ...horse,
      colorName: 'Copper Bay',
      imageUrl: '/images/breeds/morgan/copperbay.webp',
    };
    await userEvent.click(buy);

    const sentence =
      'This horse has changed color since you opened it, so take another look before you buy.';
    expect(await screen.findByText(sentence)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('img', { name: 'Moonrise Sonata' }).getAttribute('src')).toContain(
        'copperbay'
      )
    );
    expect(screen.getByText(sentence)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Buy Moonrise Sonata (4,200 EQ)' }));
    await waitFor(() =>
      expect(sent).toEqual([
        { price: 4200, color: 'Golden Bay' },
        { price: 4200, color: 'Copper Bay' },
      ])
    );
  });

  it('arriving from a breeding request, the stallion owner can accept or reject on the mare', async () => {
    serve({ success: true, data: { ...visit, id: 77, name: 'Wren', sex: 'Mare', stud: null } });
    server.use(
      http.get(`${base}/api/v1/studs/requests`, () =>
        HttpResponse.json({
          success: true,
          data: {
            requests: [
              {
                id: 41,
                status: 'PENDING',
                fee: 500,
                createdAt: new Date().toISOString(),
                resolvedAt: null,
                declineReason: null,
                sire: { id: 5, name: 'Thunder Orchard' },
                dam: { id: 77, name: 'Wren' },
                counterparty: { username: 'Maple Run' },
              },
            ],
          },
        })
      )
    );
    renderAt('/horses/77?request=41');
    await screen.findByRole('heading', { name: 'Wren' });
    await openTab('Stud / Sale');

    expect(await screen.findByRole('button', { name: 'Accept Wren (500 EQ)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
  });

  // Equoria-e7tgc.10: the answer refetches the requests; the line saying what
  // happened must not vanish with the request's PENDING status.
  it('accepting there: the line saying the mare is in foal stays after the requests refresh', async () => {
    let answered = false;
    let reads = 0;
    serve({ success: true, data: { ...visit, id: 77, name: 'Wren', sex: 'Mare', stud: null } });
    server.use(
      http.get(`${base}/api/v1/studs/requests`, () => {
        reads += 1;
        return HttpResponse.json({
          success: true,
          data: {
            requests: [
              {
                id: 41,
                status: answered ? 'COMPLETED' : 'PENDING',
                fee: 500,
                createdAt: new Date().toISOString(),
                resolvedAt: null,
                declineReason: null,
                sire: { id: 5, name: 'Thunder Orchard' },
                dam: { id: 77, name: 'Wren' },
                counterparty: { username: 'Maple Run' },
              },
            ],
          },
        });
      }),
      http.post(`${base}/api/v1/studs/requests/41/approve`, () => {
        answered = true;
        return HttpResponse.json({ success: true, data: { requestId: 41, status: 'COMPLETED' } });
      })
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderAt('/horses/77?request=41', client);
    await screen.findByRole('heading', { name: 'Wren' });
    await openTab('Stud / Sale');

    await userEvent.click(await screen.findByRole('button', { name: 'Accept Wren (500 EQ)' }));
    // The answer refetches the requests; wait until the refetched list (now
    // COMPLETED) has landed and rendered.
    await waitFor(() => expect(reads).toBeGreaterThan(1));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await act(async () => {});
    expect(
      screen.getByText('Wren is in foal to Thunder Orchard. Maple Run has been told.')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept Wren (500 EQ)' })).not.toBeInTheDocument();
  });

  it('a horse that does not exist is still "Horse Not Found"', async () => {
    serve({ success: false, message: 'Horse not found', status: 'fail' }, 404);
    renderAt('/horses/12345');

    expect(await screen.findByText('Horse Not Found')).toBeInTheDocument();
  });

  it("a visit that says the horse is the player's own never opens the read-only page", async () => {
    serve({ success: true, data: { ...visit, isOwn: true } });
    renderAt('/horses/99');

    expect(await screen.findByText('Error Loading Horse')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Moonrise Sonata' })).not.toBeInTheDocument();
  });
});
