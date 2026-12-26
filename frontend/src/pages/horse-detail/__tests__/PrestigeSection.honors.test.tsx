/**
 * The horse page's titles (Equoria-jyf8c.9) and Prestige ranks (Equoria-jyf8c.6): authored names
 * only, never a stored code, and no word for what a horse has not won or reached. The real
 * component and API client; only the server's answer is given.
 */
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import type { HorsePrestigeRecord } from '@/lib/api/horsePrestige';
import PrestigeSection from '../PrestigeSection';

const dressage = { showType: 'ridden', discipline: 'Dressage' };
const conformation = { showType: 'conformation', discipline: 'Conformation' };

let lastShowId = 0;
const show = (prestigeAwarded: number, kind = dressage, showName = 'Lantern Cup') => ({
  showId: ++lastShowId,
  showName,
  ...kind,
  placement: 1,
  prestigeAwarded,
  settledAt: '2027-02-08T12:00:00.000Z',
});
const title = (
  eventClass: string,
  prestigeAwarded: number,
  kind = dressage,
  showName = 'Moonlit Cup'
) => ({
  showId: ++lastShowId,
  showName,
  eventClass,
  ...kind,
  prestigeAwarded,
  awardedAt: '2027-02-08T12:00:00.000Z',
});
const type = (prestige: number, kind = dressage) => ({ ...kind, prestige });
const overall = (rank: string) => ({ showType: null, discipline: null, rank });
const inKind = (rank: string, kind = dressage) => ({ ...kind, rank });

async function open(record: Partial<HorsePrestigeRecord>, props: { retired?: boolean } = {}) {
  server.use(
    http.get('*/api/v1/horses/:horseId/prestige', () =>
      HttpResponse.json({
        success: true,
        horseId: 42,
        total: 0,
        byType: [],
        shows: [],
        ...record,
      })
    )
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(
    <QueryClientProvider client={client}>
      <PrestigeSection horseId={42} {...props} />
    </QueryClientProvider>
  );
  await screen.findByRole('heading', { name: 'Prestige' });
  return container;
}

const lines = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((line) => line.textContent);
const cells = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((line) => [...line.children].map((cell) => cell.textContent));
const headings = () => screen.getAllByRole('heading').map((heading) => heading.textContent);

describe('Titles won', () => {
  const parade = { showType: 'parade', discipline: 'Reining' };
  const record = {
    total: 267,
    byType: [type(60), type(90, conformation), type(117, parade)],
    shows: [show(10), show(15, conformation), show(17, parade)],
    titles: [
      title('championship', 50, dressage, 'Dressage Championship, week of February 1, 2027'),
      title('registryChampionship', 75, conformation),
      title('seasonalChampionship', 100, parade),
    ],
  };

  it('names each title with its date, its show and its Prestige, above Earned at', async () => {
    const container = await open(record);
    expect(cells('Titles won')).toEqual([
      ['Feb 8, 2027', 'Dressage Championship', 'week of February 1, 2027', '+50'],
      ['Feb 8, 2027', 'Conformation Registry Championship', 'Moonlit Cup', '+75'],
      ['Feb 8, 2027', 'Parade Seasonal Championship', 'Moonlit Cup', '+100'],
    ]);
    expect(headings()).toEqual(['Prestige', 'Titles won', 'Earned at']);
    expect(container.textContent).not.toMatch(
      /[a-z](?:Championship|Invitational)|ridden|Champion(?!ship)/
    );
  });

  it('adds up with the shows to the total on the page', async () => {
    const container = await open(record);
    const listed = [...cells('Titles won'), ...cells('Shows that earned Prestige')];
    const sum = listed.reduce((all, line) => all + Number(line.at(-1)), 0);
    expect(sum).toBe(267);
    expect(container.textContent).toContain('267 Prestige earned in all');
  });

  it('has no heading for a horse without titles', async () => {
    await open({ total: 10, byType: [type(10)], shows: [show(10)] });
    expect(headings()).toEqual(['Prestige', 'Earned at']);
    expect(screen.queryByText(/title/i)).not.toBeInTheDocument();
  });

  it('keeps the points of a title of an unknown kind, without its code', async () => {
    const container = await open({
      total: 60,
      byType: [type(60)],
      shows: [show(10)],
      titles: [title('moonlightGala', 50)],
    });
    expect(cells('Titles won')).toEqual([['Feb 8, 2027', 'Dressage title', 'Moonlit Cup', '+50']]);
    expect(container.textContent).not.toContain('moonlightGala');
  });
});

describe('the kinds of competition', () => {
  it('has one line for all Parades and one for all Conformation Shows, in the order sent', async () => {
    await open({
      total: 1391,
      byType: [
        type(20, { showType: 'conformation', discipline: 'conformation' }),
        type(2, conformation),
        type(300, { showType: 'parade', discipline: 'Dressage' }),
        type(10, { showType: 'parade', discipline: 'Reining' }),
        type(1059),
      ],
      shows: [show(1391)],
    });
    expect(lines('Prestige by competition type')).toEqual([
      'Conformation 22',
      'Parade 310',
      'Dressage 1,059',
    ]);
    expect(screen.getByText('1,391')).toBeInTheDocument();
    expect(lines('Shows that earned Prestige')[0]).toContain('+1,391');
  });
});

describe('the Prestige ranks', () => {
  const reining = { showType: 'ridden', discipline: 'Reining' };
  const unranked = /rank|recognized|accomplished|distinguished|elite|renowned|legendary/i;

  it('says the overall rank before the total, and each other rank beside its kind', async () => {
    const container = await open({
      total: 1590,
      byType: [
        type(1240),
        type(200, { showType: 'parade', discipline: 'Dressage' }),
        type(110, { showType: 'parade', discipline: 'Reining' }),
        type(40, reining),
      ],
      shows: [show(1590)],
      ranks: [
        overall('accomplished'),
        inKind('accomplished'),
        inKind('recognized', { showType: 'parade', discipline: 'Parade' }),
      ],
    });
    expect(container.textContent).toMatch(
      /^PrestigePrestige rank Accomplished1,590 Prestige earned in all/
    );
    expect(lines('Prestige by competition type')).toEqual([
      'Dressage 1,240, Accomplished',
      'Parade 310, Recognized',
      'Reining 40',
    ]);
    expect(container.textContent).not.toMatch(/accomplished|recognized|next|to go|unranked/);
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it.each([
    ['recognized', 'Recognized'],
    ['accomplished', 'Accomplished'],
    ['distinguished', 'Distinguished'],
    ['elite', 'Elite'],
    ['renowned', 'Renowned'],
    ['legendary', 'Legendary'],
  ])('%s has its authored name', async (rank, words) => {
    await open({ total: 300, byType: [type(300)], shows: [show(300)], ranks: [overall(rank)] });
    expect(screen.getByText(/^Prestige rank/)).toHaveTextContent(`Prestige rank ${words}`);
  });

  it('says a rank in one kind only there', async () => {
    const container = await open({
      total: 22,
      byType: [type(22, { showType: 'conformation', discipline: 'conformation' })],
      shows: [show(22, conformation)],
      ranks: [inKind('recognized', conformation)],
    });
    expect(lines('Prestige by competition type')).toEqual(['Conformation 22, Recognized']);
    expect(container.textContent).not.toContain('Prestige rank');
  });

  it('says nothing about ranks for a horse without one', async () => {
    const container = await open({ total: 40, byType: [type(40)], shows: [show(40)] });
    expect(container.textContent).not.toMatch(unranked);
  });

  it('shows no rank for a code it does not know, and never the code', async () => {
    const container = await open({
      total: 300,
      byType: [type(300)],
      shows: [show(300)],
      ranks: [overall('moonlit'), inKind('moonlit')],
    });
    expect(container.textContent).not.toMatch(/moonlit|Prestige rank/);
    expect(lines('Prestige by competition type')).toEqual(['Dressage 300']);
  });

  it('keeps the ranks of a horse whose shows are gone, with no empty amounts or lists', async () => {
    const container = await open({ ranks: [overall('accomplished'), inKind('accomplished')] });
    expect(screen.getByText(/^Prestige rank/)).toHaveTextContent('Prestige rank Accomplished');
    expect(lines('Prestige by competition type')).toEqual(['Dressage, Accomplished']);
    expect(headings()).toEqual(['Prestige']);
    expect(container.textContent).not.toMatch(/0|earned/);
  });
});

describe('a horse that earned no Prestige', () => {
  it('may still earn some while it shows', async () => {
    await open({}, { retired: false });
    expect(screen.getByText(/No Prestige earned yet/)).toBeInTheDocument();
  });

  it('is not told how to earn it once it is retired', async () => {
    const container = await open({}, { retired: true });
    expect(
      screen.getByText('This horse earned no Prestige in its show years.')
    ).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/yet|placing/);
  });

  it('a retired horse keeps its honors', async () => {
    await open(
      {
        total: 360,
        byType: [type(360)],
        shows: [show(310)],
        titles: [title('championship', 50)],
        ranks: [overall('recognized'), inKind('recognized')],
      },
      { retired: true }
    );
    expect(headings()).toEqual(['Prestige', 'Titles won', 'Earned at']);
    expect(screen.getByText(/^Prestige rank/)).toHaveTextContent('Prestige rank Recognized');
  });
});
