/**
 * The horse page put together (Equoria-mz0at.15; Q-DESK-922, horsepage.jpg): what
 * stands on it and in what order, its tabs and their addresses, its sections and its
 * windows, for the owner and for a visitor. No route leads to it before Equoria-mz0at.5.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  asked,
  button,
  daysOld,
  go,
  nameOnPlate,
  never,
  nowSays,
  open,
  openTab,
  readAgain,
  refuse,
  seen,
  serve,
  sonata,
  stall,
  tab,
  thunder,
} from './horsePageHelpers';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

const strip = () => document.querySelector<HTMLElement>('.horse-page-strip')!;
const panel = () => screen.getByRole('tabpanel');
const visitorTabs = [
  'Overview',
  'Disciplines',
  'Genetics',
  'Conformation',
  'Gaits',
  'Show Results',
  'Pedigree',
  'Progeny',
  'Stud / Sale',
];

it('is on no route and behind no link yet', () => {
  const read = (file: string) => readFileSync(path.join(__dirname, '../../..', file), 'utf8');
  const all = read('nav-items.tsx') + read('App.tsx') + read('pages/HorseDetailPage.tsx');
  expect(all).not.toMatch(/\bHorsePage\b/);
});

describe('the whole page', () => {
  it('stands in order: stall with its buttons, strip, signs, open section', async () => {
    serve();
    open();
    const name = await nameOnPlate('Thunder');
    const parts = [
      screen.getByRole('link', { name: 'Back to Horse List' }),
      screen.getByRole('img', { name: 'Thunder' }),
      name,
      screen.getByTestId('horse-action-bar'),
      screen.getByTestId('show-record'),
      screen.getByRole('tablist', { name: 'Horse details tabs' }),
      panel(),
    ];
    parts.reduce((before, after) => {
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      return after;
    });
    expect(stall()).toContainElement(screen.getByTestId('horse-action-bar'));
    expect(panel()).toHaveClass('horse-page-panel');
    expect(panel()).toHaveAccessibleName('Overview');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('puts nothing in the bar above the menu', async () => {
    serve();
    open();
    await nameOnPlate('Thunder');
    expect(document.querySelector('[data-testid^="contextual-bottom-actions"]')).toBeNull();
    expect(screen.getAllByTestId('horse-action-bar')).toHaveLength(1);
  });

  it('gives a visitor the same page to read: no buttons, no pencil, nothing in their place', async () => {
    serve();
    open('/horses/99');
    await nameOnPlate('Moonrise Sonata');
    expect(screen.getByTestId('horse-owner-line')).toHaveTextContent('Owned by Alder Hollow');
    expect(screen.queryByTestId('horse-action-bar')).toBeNull();
    expect(document.querySelector('.horse-stall__actions')).toBeNull();
    expect(screen.queryByRole('button', { name: /name/i })).toBeNull();
    expect(screen.getAllByRole('tab').map((each) => each.textContent)).toEqual(visitorTabs);
    expect(screen.queryByRole('button', { name: /Rider/ })).toBeNull();
  });

  it.each(['/horses/7', '/horses/99'])(
    'shows no genotype, hidden trait or code name at %s',
    async (address) => {
      const secret = {
        genotype: 'markerGenotypeEeAa',
        epigeneticFlags: ['markerHiddenTrait'],
        epigeneticModifiers: { hidden: ['markerHiddenTrait'] },
      };
      const phenotype = { colorName: 'Golden Bay', markerCamelKey: true, ...secret };
      serve({
        '/horses/7': { ...thunder, ...secret, phenotype },
        '/horses/99/visit': { ...sonata, ...secret, phenotype },
      });
      open(address);
      await screen.findByRole('tablist');
      for (const name of screen.getAllByRole('tab').map((each) => each.textContent!)) {
        fireEvent.click(tab(name));
        await waitFor(() => expect(panel()).toHaveAccessibleName(name));
        await waitFor(() => expect(seen.queries.isFetching()).toBe(0));
        expect(document.body.innerHTML, name).not.toMatch(/marker/i);
      }
    }
  );
});

describe('the strip', () => {
  it('View Parents opens the sire', async () => {
    serve();
    open();
    await nameOnPlate('Thunder');
    expect(strip()).toContainElement(button('View Parents'));
    fireEvent.click(button('View Parents'));
    await nameOnPlate('Midnight Ledger');
    expect(seen.address).toBe('/horses/50');
    // This one's sire is not known: no button, and no row for it.
    expect(screen.queryByRole('button', { name: 'View Parents' })).toBeNull();
    expect(strip().querySelectorAll('.horse-page-strip__row')).toHaveLength(2);
  });

  it('nominates a retired horse, for the owner', async () => {
    serve({
      '/horses/7': { ...thunder, age: 22, ageYears: 22, sireId: null },
      '/hall-of-fame/horses/7': { inducted: false, nominated: false, canNominate: true },
    });
    open();
    const nominate = await screen.findByRole('button', { name: /^Nominate horse/ });
    expect(strip()).toContainElement(nominate);
    expect(screen.queryByTestId('action-train')).toBeNull();
  });

  it('leaves the row quite empty when there is nothing to nominate', async () => {
    serve({
      '/horses/7': { ...thunder, age: 22, ageYears: 22, sireId: null },
      '/hall-of-fame/horses/7': { inducted: false, nominated: false, canNominate: false },
    });
    open();
    await nameOnPlate('Thunder');
    await waitFor(() => expect(asked).toContain('GET /hall-of-fame/horses/7'));
    await waitFor(() => expect(seen.queries.isFetching()).toBe(0));
    const rows = [...strip().querySelectorAll('.horse-page-strip__row')];
    expect(rows.filter((row) => row.childNodes.length === 0)).toHaveLength(1);
    expect(rows.filter((row) => row.textContent === '')).toHaveLength(1);
  });

  it('asks nothing about the Hall of Fame for a visitor', async () => {
    serve({ '/horses/99/visit': { ...sonata, age: 22 } });
    open('/horses/99');
    await nameOnPlate('Moonrise Sonata');
    await waitFor(() => expect(seen.queries.isFetching()).toBe(0));
    expect(asked.filter((each) => each.includes('hall-of-fame'))).toEqual([]);
  });

  it("names the sire of a mare's foal", async () => {
    const inFoal = { sex: 'Mare', inFoalSinceDate: daysOld(2), pregnancySireId: 50 };
    serve({ '/horses/7': { ...thunder, ...inFoal } });
    open();
    // His name comes with the stable list, which may arrive after the mare herself.
    await waitFor(() =>
      expect(screen.getByTestId('pregnancy-sire-name')).toHaveTextContent('Midnight Ledger')
    );
  });

  it("names another player's stallion a mare is in foal to", async () => {
    const inFoal = { sex: 'Mare', inFoalSinceDate: daysOld(2), pregnancySireId: 99 };
    serve({ '/horses/7': { ...thunder, ...inFoal } });
    open();
    await waitFor(() =>
      expect(screen.getByTestId('pregnancy-sire-name')).toHaveTextContent(/^Moonrise Sonata$/)
    );
    // Read only as a visitor reads him: the page is still her own horse's.
    expect(screen.queryByTestId('horse-owner-line')).toBeNull();
  });

  it.each([
    ['on its way', never],
    ['refused', refuse(500)],
    ['gone', refuse(404, 'Horse not found')],
  ])('shows no number for a sire whose name is %s', async (_what, answer) => {
    const inFoal = { sex: 'Mare', inFoalSinceDate: daysOld(2), pregnancySireId: 99 };
    serve({ '/horses/7': { ...thunder, ...inFoal }, '/horses/99/visit': answer });
    open();
    await nameOnPlate('Thunder');
    await waitFor(() => expect(asked).toContain('GET /horses/99/visit'));
    expect(screen.getByTestId('pregnancy-sire-name')).toHaveTextContent(
      /^A stallion whose name is not at hand$/
    );
  });

  it.each([
    ['Stallion', 5, "Thunder's place at stud and on the sale list."],
    ['Mare', 5, "Thunder's place on the sale list."],
    ['Filly', 1, "Thunder's place on the sale list."],
    ['Colt', 1, "Thunder's place on the sale list."],
  ])('says what the Stud / Sale section holds for a %s', async (sex, age, words) => {
    serve({ '/horses/7': { ...thunder, sex, age, ageYears: age } });
    open('/horses/7?tab=stud-sale');
    await nameOnPlate('Thunder');
    expect(await screen.findByText(words)).toBeInTheDocument();
  });
});

describe('the tabs', () => {
  it('open from the address, change it, and keep the rest of it', async () => {
    serve();
    open('/horses/7?tab=pedigree&request=12');
    await nameOnPlate('Thunder');
    expect(openTab()).toBe(tab('Pedigree'));
    await userEvent.click(tab('Stud / Sale'));
    expect(seen.address).toBe('/horses/7?tab=stud-sale&request=12');
    await userEvent.click(tab('Overview'));
    expect(seen.address).toBe('/horses/7?request=12');
    expect(panel()).toHaveAccessibleName('Overview');
  });

  it('hold the honors of a horse, retired or not (Equoria-jyf8c.6)', async () => {
    const none = { horseId: 7, total: 0, byType: [], shows: [] };
    serve({
      '/horses/7': { ...thunder, age: 22, ageYears: 22, dateOfBirth: daysOld(156) },
      '/horses/7/prestige': none,
      '/horses/99/prestige': {
        ...none,
        ranks: [{ showType: null, discipline: null, rank: 'recognized' }],
      },
    });
    open('/horses/7?tab=show-results');
    expect(
      await screen.findByText('This horse earned no Prestige in its show years.')
    ).toBeInTheDocument();
    await go('/horses/99?tab=show-results');
    expect(await screen.findByText(/^Prestige rank/)).toHaveTextContent('Prestige rank Recognized');
  });

  it('open Overview for a word that is no tab', async () => {
    serve();
    open('/horses/7?tab=coat');
    await nameOnPlate('Thunder');
    expect(openTab()).toBe(tab('Overview'));
  });

  it.each(['training', 'progression', 'tack'])(
    'open Overview for a visitor whose link says %s, with one tab in the Tab order',
    async (id) => {
      serve();
      open(`/horses/99?tab=${id}`);
      await nameOnPlate('Moonrise Sonata');
      expect(openTab()).toBe(tab('Overview'));
      expect(screen.getAllByRole('tab').filter((each) => each.tabIndex === 0)).toEqual([
        tab('Overview'),
      ]);
      expect(panel()).toHaveAccessibleName('Overview');
    }
  );

  const inOrder = async (names: string[]) => {
    fireEvent.click(tab(names[0]));
    tab(names[0]).focus();
    for (const name of names.slice(1)) {
      await userEvent.keyboard('{ArrowRight}');
      expect(tab(name)).toHaveFocus();
    }
  };
  const ownerWork = ['Gaits', 'Progression', 'Training', 'Show Results', 'Pedigree', 'Progeny'];

  it("keep their arrow order after another player's horse, on your own from the cache", async () => {
    serve();
    open('/horses/7');
    await nameOnPlate('Thunder');
    await go('/horses/99');
    await nameOnPlate('Moonrise Sonata');
    await go('/horses/7');
    await nameOnPlate('Thunder');
    await inOrder([...ownerWork, 'Tack', 'Stud / Sale']);
  });

  it('keep their arrow order when the horse you are looking at becomes yours', async () => {
    serve({ '/horses/8': refuse(404), '/horses/8/visit': { ...sonata, id: 8 } });
    open('/horses/8');
    await nameOnPlate('Moonrise Sonata');
    nowSays({ '/horses/8': { ...thunder, id: 8, name: 'Moonrise Sonata' } });
    await readAgain('horses');
    await screen.findByTestId('horse-action-bar');
    await inOrder([...ownerWork, 'Tack', 'Stud / Sale']);
  });
});

describe('the sections and their windows', () => {
  it.each([
    ['Overview', 'horse-detail-breed'],
    ['Stud / Sale', 'stud-sale-tab'],
  ])('%s is there', async (name, testId) => {
    serve();
    open();
    await nameOnPlate('Thunder');
    await userEvent.click(tab(name));
    expect(await within(panel()).findByTestId(testId)).toBeInTheDocument();
  });

  it('Overview opens the temperaments, and the owner’s riders', async () => {
    serve();
    open();
    await nameOnPlate('Thunder');
    await userEvent.click(screen.getByTestId('temperament-reference-open'));
    const temperaments = await screen.findByRole('dialog');
    expect(temperaments).toHaveTextContent(/temperament/i);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    fireEvent.click(screen.getByTestId('action-assign-rider'));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/rider/i);
  });

  it.each([
    ['the stall', 'action-list-for-sale'],
    ['Stud / Sale', 'sale-listing-btn'],
  ])('the sale window opens from %s', async (_where, testId) => {
    serve();
    open('/horses/7?tab=stud-sale');
    await nameOnPlate('Thunder');
    fireEvent.click(await screen.findByTestId(testId));
    expect(await screen.findByTestId('list-for-sale-modal')).toHaveTextContent('Thunder');
  });

  it('Delist in Stud / Sale reads her again, and says why it was refused', async () => {
    const listed = { ...thunder, forSale: true, salePrice: 900 };
    serve({ '/horses/7': listed, 'DELETE /marketplace/list/7': refuse(400) });
    open('/horses/7?tab=stud-sale');
    await nameOnPlate('Thunder');
    fireEvent.click(await within(panel()).findByRole('button', { name: /delist/i }));
    expect(await within(panel()).findByRole('alert')).toHaveTextContent(
      "That horse isn't listed for sale any more."
    );

    expect(screen.getByText('For Sale — 900 EQ')).toBeInTheDocument();
    nowSays({ '/horses/7': thunder, 'DELETE /marketplace/list/7': {} });
    fireEvent.click(within(panel()).getByRole('button', { name: /delist/i }));
    await waitFor(() => expect(screen.queryByText(/^For Sale —/)).toBeNull());
  });

  it('a new foal has its birth card once, for its owner only', async () => {
    const born = daysOld(4);
    const card = {
      card: { sex: 'Colt', colorName: 'Bay', markings: null, sire: null, dam: null, traits: [] },
    };
    serve({
      '/horses/7': { ...thunder, age: 0, ageYears: 0, dateOfBirth: born },
      '/horses/7/birth-card': card,
      '/horses/99/visit': { ...sonata, age: 0, dateOfBirth: born },
      '/horses/99/birth-card': card,
    });
    const page = open();
    expect(await screen.findByTestId('foal-birth-card')).toHaveTextContent('A foal is born');
    page.unmount();

    open('/horses/99');
    await nameOnPlate('Moonrise Sonata');
    await waitFor(() => expect(seen.queries.isFetching()).toBe(0));
    expect(screen.queryByTestId('foal-birth-card')).toBeNull();
    expect(asked).not.toContain('GET /horses/99/birth-card');
  });
});
