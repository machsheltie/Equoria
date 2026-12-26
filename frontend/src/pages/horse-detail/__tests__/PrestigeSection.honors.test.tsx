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
