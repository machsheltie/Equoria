/**
 * The Pedigree tab is a five-generation pedigree in an open book (Equoria-kvaii).
 *
 * Owner ruling BF-05-06 (2026-12-04): horse pages are public and read-only for
 * every player, and the Pedigree tab shows five generations laid across an open
 * two-page book (studbook.jpg). Owner ruling 2026-12-07: no separate stud-book
 * page; the tree itself uses both pages — the horse, its parents and
 * grandparents on the left, great-grandparents to the fifth generation on the
 * right (62 ancestor places). Every recorded ancestor links to that horse's
 * own page; an unrecorded one is an authored empty place, never a made-up horse.
 *
 * Old behaviour: two boxes, "View Sire Profile" and "View Dam Profile", read
 * from the horse's own parent ids, and nothing further back.
 *
 * Real PedigreeTab and hooks; GET /api/v1/horses/:id/pedigree and
 * /offspring are answered by MSW at the HTTP boundary.
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import PedigreeTab from '../PedigreeTab';
import type { Horse } from '../HorseDetailPageTypes';
import type { HorsePedigreeEntry } from '@/lib/api/horses';
import { server } from '@/test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const PEDIGREE = `${base}/api/v1/horses/41/pedigree`;
const OFFSPRING = `${base}/api/v1/horses/41/offspring`;

const horse = {
  id: 41,
  name: 'Starlit Meadow',
  parentIds: { sireId: 3, damId: 4 },
} as unknown as Horse;

let nextId = 1000;

function entry(name: string, extra: Partial<HorsePedigreeEntry> = {}): HorsePedigreeEntry {
  nextId += 1;
  return {
    id: nextId,
    name,
    sex: 'Stallion',
    breed: 'Thoroughbred',
    colorName: 'Bay',
    shade: null,
    dateOfBirth: '2012-04-01T00:00:00.000Z',
    imageUrl: null,
    title: null,
    hallOfFame: false,
    sire: null,
    dam: null,
    ...extra,
  };
}

/** A full line of ancestors `depth` generations deep beneath `label`. */
function line(label: string, depth: number, sex = 'Stallion'): HorsePedigreeEntry {
  return entry(label, {
    sex,
    sire: depth > 0 ? line(`${label} S`, depth - 1) : null,
    dam: depth > 0 ? line(`${label} D`, depth - 1, 'Mare') : null,
  });
}

/**
 * Starlit Meadow with five full generations, except that her dam's dam is not
 * recorded, and one line-bred grandsire who fills two places.
 */
function fullPedigree(): HorsePedigreeEntry {
  const grandsire = line('Old Lantern', 3);
  grandsire.hallOfFame = true;
  grandsire.title = 'Grand Champion';
  const sire = entry('Midnight Ledger', { sire: grandsire, dam: line('Sire Dam', 3, 'Mare') });
  const dam = entry('Moonlit Hollow', { sex: 'Mare', sire: grandsire, dam: null });
  return entry('Starlit Meadow', {
    id: 41,
    sex: 'Mare',
    colorName: 'Bay',
    shade: 'dark',
    title: 'Champion',
    hallOfFame: true,
    dateOfBirth: '2024-05-02T00:00:00.000Z',
    sire,
    dam,
  });
}

function serve(pedigree: unknown, status = 200) {
  server.use(
    http.get(PEDIGREE, () => HttpResponse.json(pedigree, { status })),
    http.get(OFFSPRING, () => HttpResponse.json({ success: true, data: [] }))
  );
}

function renderTab() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/horses/41']}>
        <Routes>
          <Route path="/horses/41" element={<PedigreeTab horse={horse} />} />
          <Route path="/horses/:id" element={<p>Another horse page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const spread = () => within(screen.getByTestId('studbook-spread'));

describe('PedigreeTab — the five-generation pedigree across an open book (Equoria-kvaii)', () => {
  it('names the white pattern that shows on the horse and on an ancestor (Q-DESK-1088 A)', async () => {
    const sire = entry('Midnight Ledger', { colorName: 'Chestnut', whitePattern: 'Frame Sabino' });
    serve({
      success: true,
      data: entry('Starlit Meadow', {
        id: 41,
        shade: 'dark',
        whitePattern: 'Tobiano',
        sire,
        dam: entry('Moonlit Hollow', { sex: 'Mare', colorName: 'Palomino' }),
      }),
    });
    renderTab();

    const root = within(await screen.findByTestId('studbook-horse'));
    expect(root.getByText('Dark Bay Tobiano')).toBeInTheDocument();
    const place = (id: string) => within(screen.getByTestId(id));
    expect(place('pedigree-sire').getByText('Chestnut Frame Sabino')).toBeInTheDocument();
    expect(place('pedigree-dam').getByText('Palomino')).toBeInTheDocument();
  });

  it('is only the book: the foals are on the Progeny tab (Q-DESK-464 A, Equoria-vdsgk.3)', async () => {
    serve({ success: true, data: fullPedigree() });
    let asked = 0;
    server.use(
      http.get(OFFSPRING, () => {
        asked += 1;
        return HttpResponse.json({
          success: true,
          data: [
            { id: 90, name: 'Moonflower' },
            { id: 91, name: 'Halcyon Rose' },
          ],
        });
      })
    );
    renderTab();
    await screen.findByTestId('studbook-horse');

    // A list that is still there asks for the foals as soon as the tab opens.
    expect(screen.queryByRole('link', { name: /Moonflower|Halcyon Rose/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/offspring|foals/i)).not.toBeInTheDocument();
    expect(asked).toBe(0);
  });

  it('lays the tree across both pages: horse to grandparents left, older generations right', async () => {
    serve({ success: true, data: fullPedigree() });
    renderTab();

    const horseRoot = await screen.findByTestId('studbook-horse');
    expect(within(horseRoot).getByRole('heading', { name: 'Starlit Meadow' })).toBeInTheDocument();
    expect(within(horseRoot).getByText('Dark Bay')).toBeInTheDocument();

    const leftPage = screen.getByRole('region', { name: /parents and grandparents/i });
    const rightPage = screen.getByRole('region', { name: /great-grandparents to the fifth/i });
    expect(leftPage).toContainElement(horseRoot);
    const generationsOn = (page: HTMLElement) =>
      new Set(
        Array.from(page.querySelectorAll('[data-generation]')).map((el) =>
          el.getAttribute('data-generation')
        )
      );
    expect(generationsOn(leftPage)).toEqual(new Set(['1', '2']));
    expect(generationsOn(rightPage)).toEqual(new Set(['3', '4', '5']));

    // Owner ruling 2026-12-07: no separate stud-book page or copy.
    expect(screen.queryByText(/stud ?book/i)).not.toBeInTheDocument();

    // Every place of the five generations is drawn: 2 + 4 + 8 + 16 + 32.
    expect(document.querySelectorAll('[data-generation]')).toHaveLength(62);
    for (const generation of ['1', '2', '3', '4', '5']) {
      expect(
        document.querySelectorAll(`[data-generation="${generation}"]`),
        `generation ${generation}`
      ).toHaveLength(2 ** Number(generation));
    }
  });

  it('links every recorded ancestor, to the fifth generation, to that horse’s page', async () => {
    const pedigree = fullPedigree();
    serve({ success: true, data: pedigree });
    renderTab();
    await screen.findByTestId('studbook-horse');

    // 62 places, less the unrecorded dam's dam and the 14 places behind her.
    const links = spread().getAllByRole('link');
    expect(links).toHaveLength(47);

    // The sire's dam's line: each of its horses fills one place only.
    const fifth = pedigree.sire!.dam!.sire!.sire!.sire!;
    expect(spread().getByRole('link', { name: new RegExp(`: ${fifth.name}$`) })).toHaveAttribute(
      'href',
      `/horses/${fifth.id}`
    );
    expect(within(screen.getByTestId('pedigree-sire')).getByRole('link')).toHaveAttribute(
      'href',
      `/horses/${pedigree.sire!.id}`
    );
    expect(within(screen.getByTestId('pedigree-dam')).getByRole('link')).toHaveAttribute(
      'href',
      `/horses/${pedigree.dam!.id}`
    );
  });

  it('names each place by its relation for a screen reader', async () => {
    const pedigree = fullPedigree();
    serve({ success: true, data: pedigree });
    renderTab();
    await screen.findByTestId('studbook-horse');

    // The parents are named "Sire: <name>" and "Dam: <name>" (tests/e2e/horse-profile-visitor.spec.ts
    // finds the dam by this name).
    expect(
      within(screen.getByTestId('pedigree-sire')).getByRole('link', {
        name: `Sire: ${pedigree.sire!.name}`,
      })
    ).toHaveAttribute('href', `/horses/${pedigree.sire!.id}`);
    expect(
      within(screen.getByTestId('pedigree-dam')).getByRole('link', {
        name: `Dam: ${pedigree.dam!.name}`,
      })
    ).toHaveAttribute('href', `/horses/${pedigree.dam!.id}`);
    expect(
      spread().getByRole('link', { name: `Sire's dam: ${pedigree.sire!.dam!.name}` })
    ).toBeInTheDocument();
    expect(
      spread().getByRole('link', {
        name: `Sire's dam's sire's sire's dam: ${pedigree.sire!.dam!.sire!.sire!.dam!.name}`,
      })
    ).toBeInTheDocument();
  });

  it('places a line-bred ancestor in both of its places', async () => {
    const pedigree = fullPedigree();
    serve({ success: true, data: pedigree });
    renderTab();
    await screen.findByTestId('studbook-horse');

    const grandsire = pedigree.sire!.sire!;
    const both = spread().getAllByRole('link', { name: new RegExp(`: ${grandsire.name}$`) });
    expect(both).toHaveLength(2);
    for (const link of both) {
      expect(link).toHaveAttribute('href', `/horses/${grandsire.id}`);
    }
  });

  it('shows an unrecorded ancestor as an empty place, never a made-up horse', async () => {
    serve({ success: true, data: fullPedigree() });
    renderTab();
    await screen.findByTestId('studbook-horse');

    const unrecorded = spread().getAllByText('Not recorded');
    expect(unrecorded).toHaveLength(1);
    expect(unrecorded[0].closest('[data-generation]')).toHaveAttribute('data-generation', '2');
    expect(unrecorded[0].closest('a')).toBeNull();
  });

  it('shows coat colour names, and real honors as seals', async () => {
    serve({ success: true, data: fullPedigree() });
    renderTab();

    const horseRoot = await screen.findByTestId('studbook-horse');
    const honors = within(horseRoot).getByRole('list', { name: /honors/i });
    expect(within(honors).getByText('Champion')).toBeInTheDocument();
    expect(within(honors).getByText('Hall of Fame')).toBeInTheDocument();
    // The inducted grandsire carries his seal in the tree, in words too.
    expect(spread().getAllByText(/Hall of Fame/).length).toBeGreaterThanOrEqual(1);
    expect(spread().getAllByText('Bay').length).toBeGreaterThan(0);
  });

  it('says honestly when a horse has no honors yet', async () => {
    const pedigree = fullPedigree();
    pedigree.title = null;
    pedigree.hallOfFame = false;
    serve({ success: true, data: pedigree });
    renderTab();

    const horseRoot = await screen.findByTestId('studbook-horse');
    expect(within(horseRoot).getByText(/No honors recorded yet/i)).toBeInTheDocument();
    expect(within(horseRoot).queryByRole('list', { name: /honors/i })).not.toBeInTheDocument();
  });

  it('travels to an ancestor’s page when it is chosen', async () => {
    const pedigree = fullPedigree();
    serve({ success: true, data: pedigree });
    const user = userEvent.setup();
    renderTab();
    await screen.findByTestId('studbook-horse');

    await user.click(
      spread().getByRole('link', {
        name: new RegExp(`: ${pedigree.sire!.dam!.sire!.sire!.name}$`),
      })
    );
    expect(await screen.findByText('Another horse page')).toBeInTheDocument();
  });

  it('opens on a horse with no recorded parents: the line begins with it', async () => {
    serve({ success: true, data: entry('Starlit Meadow', { id: 41, sex: 'Mare' }) });
    renderTab();
    await screen.findByTestId('studbook-horse');

    expect(spread().getByText(/No parents are recorded for Starlit Meadow/i)).toBeInTheDocument();
    expect(spread().getAllByText('Not recorded')).toHaveLength(2);
    expect(spread().queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows the book loading, never an empty pedigree, while the server has not answered', async () => {
    server.use(
      http.get(PEDIGREE, async () => {
        await delay(50);
        return HttpResponse.json({ success: true, data: fullPedigree() });
      }),
      http.get(OFFSPRING, () => HttpResponse.json({ success: true, data: [] }))
    );
    renderTab();

    expect(screen.getByRole('status', { name: /Opening the pedigree/i })).toBeInTheDocument();
    expect(screen.queryByText('Not recorded')).not.toBeInTheDocument();
    expect(await screen.findByTestId('studbook-horse')).toBeInTheDocument();
  });

  it('shows a failure with a retry that really asks again, never a false empty', async () => {
    let calls = 0;
    server.use(
      http.get(PEDIGREE, () => {
        calls += 1;
        return calls === 1
          ? HttpResponse.json({ success: false, message: 'boom' }, { status: 500 })
          : HttpResponse.json({ success: true, data: fullPedigree() });
      }),
      http.get(OFFSPRING, () => HttpResponse.json({ success: true, data: [] }))
    );
    const user = userEvent.setup();
    renderTab();

    const alert = await screen.findByRole('alert');
    expect(within(alert).getByText(/Couldn't open the pedigree/i)).toBeInTheDocument();
    expect(screen.queryByText('Not recorded')).not.toBeInTheDocument();
    expect(screen.queryByText('boom')).not.toBeInTheDocument();

    await user.click(within(alert).getByRole('button', { name: /try again/i }));
    expect(await screen.findByTestId('studbook-horse')).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('shows whole horses in wide gilt frames, never cut round (Equoria-3tg70, Q-DESK-1076)', async () => {
    serve({ success: true, data: fullPedigree() });
    renderTab();
    await screen.findByTestId('studbook-horse');
    const pictures = [...screen.getByTestId('studbook-spread').querySelectorAll('img')];
    // The horse, two parents, three recorded grandparents and their six parents.
    expect(pictures.length).toBe(12);
    for (const picture of pictures) {
      expect(picture.closest('.studbook-medallion')).toHaveClass('horse-picture');
    }
    const css = readFileSync(path.resolve(__dirname, '../PedigreeTab.css'), 'utf8');
    const frames = css.match(/[^{}]*\.studbook-medallion[^{}]*\{[^}]*\}/g) ?? [];
    expect(frames.length).toBeGreaterThan(2);
    expect(frames.join('')).toContain('var(--studbook-gilt)');
    expect(frames.join('')).not.toMatch(/50%|object-fit|\bheight:/);
  });
});
