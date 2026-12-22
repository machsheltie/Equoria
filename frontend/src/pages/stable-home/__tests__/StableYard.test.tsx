/** The yard's order, names and links, and that it is authored (Equoria-7ho8q.5). */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  answer,
  failing,
  opening,
  renderYard,
  residents,
  serveYard,
  standouts,
} from './yardTestKit';

const inOrder = [
  ['View Horses', '/stable'],
  ['Emberdawn, first last night, 1,058 points', '/horses/11'],
  ['Requires Care, 2', '/stable?show=needs-care'],
  ['Can Train, 3', '/stable?show=can-train'],
  ['Breedable Mares, 4', '/stable?show=breedable-mares'],
  ['Windhaven, second last night, 41 points', '/horses/12'],
  ['Nightfall, third last night, 1 point', '/horses/13'],
];

async function everythingIn() {
  await screen.findByRole('link', { name: 'Can Train, 3' });
  await screen.findByRole('link', { name: 'Requires Care, 2' });
  await screen.findByRole('link', { name: /^Emberdawn/ });
}

describe('StableYard', () => {
  it('reads and tabs as door, first, Stable Rounds, second, third', async () => {
    const user = userEvent.setup();
    serveYard();
    renderYard();
    await everythingIn();

    expect(screen.getAllByRole('heading').map((h) => [h.tagName, h.textContent])).toEqual([
      ['H1', 'My Stable'],
      ['H2', "Last Night's Standouts"],
      ['H2', 'Stable Rounds'],
    ]);
    const links = inOrder.map(([name]) => screen.getByRole('link', { name }));
    expect(links.map((link) => link.getAttribute('href'))).toEqual(inOrder.map(([, to]) => to));
    expect(screen.getAllByRole('link')).toEqual(links);
    for (const link of links) {
      await user.tab();
      expect(link).toHaveFocus();
    }
  });

  it('skips dark stalls and lines of 0 with Tab', async () => {
    const user = userEvent.setup();
    serveYard({ openings: standouts.slice(0, 1), canTrain: [] });
    renderYard();
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Stable Rounds' })).toHaveTextContent('Can Train 0')
    );
    await screen.findByRole('link', { name: 'Requires Care, 2' });
    await screen.findByRole('link', { name: /^Emberdawn/ });
    for (const name of [inOrder[0][0], inOrder[1][0], inOrder[2][0], inOrder[4][0]]) {
      await user.tab();
      expect(screen.getByRole('link', { name })).toHaveFocus();
    }
    await user.tab();
    expect(document.body).toHaveFocus();
  });

  it('writes rank and points, one point, and a long name in full', async () => {
    const name = 'Moonlit Silverthorn of Northern Lanterns';
    expect(name).toHaveLength(40);
    serveYard({ openings: [opening(1, name, { rank: 1, points: 12 }), standouts[2]] });
    renderYard();
    const words = await screen.findByText(name);
    expect(words).toHaveClass('yard-honors__name--long');
    expect(screen.getByText(/3rd/)).toHaveTextContent(/^3rd · 1 point$/);
  });
});

describe('authored, not stock', () => {
  const folder = path.resolve(process.cwd(), 'src/pages/stable-home');
  const read = (file: string) => readFileSync(path.join(folder, file), 'utf8');
  const shared = (file: string) =>
    readFileSync(path.resolve(process.cwd(), 'src/styles', file), 'utf8');
  const css = read('stableHome.css') + read('yardPlaces.css');

  it('uses only its own classes and the shared horse page ones, and no stock icon', async () => {
    const seen = new Set<string>();
    const look = (container: HTMLElement) => {
      expect(container.querySelector('svg')).toBeNull();
      for (const node of container.querySelectorAll('[class]'))
        node.classList.forEach((name) => seen.add(name));
    };

    serveYard();
    const ready = renderYard({ visit: 'firstDay' });
    look(ready.container);
    await everythingIn();
    look(ready.container);
    ready.unmount();

    serveYard({ openings: residents });
    answer('stableHome', failing);
    answer('training', failing);
    const failed = renderYard({ visit: 'welcome' });
    await waitFor(() => expect(screen.getAllByRole('button')).toHaveLength(2));
    look(failed.container);
    failed.unmount();

    serveYard({ openings: [], horses: [] });
    const empty = renderYard();
    await screen.findByText('Your stalls are ready');
    look(empty.container);

    expect(seen.size).toBeGreaterThan(30);
    expect([...seen].filter((name) => !/^(yard-|stable-yard|horse-page-)/.test(name))).toEqual([]);
  });

  it('defines every class and token it uses', () => {
    const markup = readdirSync(folder)
      .filter((file) => file.endsWith('.tsx'))
      .map(read)
      .join('\n');
    const written = markup.match(/(?<=["'` ])(?:yard|stable-yard|horse-page)-[\w-]*\w/g) ?? [];
    const ids = ['yard-rounds-title', 'yard-strip-title', 'yard-opening', 'yard-honors__stall--'];
    const classes = [...new Set(written)].filter((name) => !ids.includes(name));
    expect(classes.length).toBeGreaterThan(30);
    const defined = css + shared('horsePage.css');
    expect(
      classes.filter(
        (name) => !new RegExp(`\\.${name}(?![\\w-])`).test(defined) && name !== 'yard-place'
      )
    ).toEqual([]);

    const tokens = shared('tokens.css');
    const used = [...css.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
    expect(
      [...new Set(used)].filter((name) => !tokens.includes(`${name}:`) && !css.includes(`${name}:`))
    ).toEqual([]);
  });

  it('stops the sparks for either reduced-motion setting, and keeps the glow', () => {
    const still = /\.yard-door__sparks\s*\{\s*animation: none;/;
    const [, media = ''] = css.split('@media (prefers-reduced-motion: reduce)');
    expect(media.slice(0, 200)).toMatch(still);
    expect(css).toMatch(
      /:root\[data-reduced-motion='true'\] \.yard-door__sparks\s*\{\s*animation: none;/
    );
    expect(css.match(/animation:(?! none)/g)).toHaveLength(1);
  });
});
