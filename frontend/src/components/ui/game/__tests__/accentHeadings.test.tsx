/**
 * The Enchanted Accent (Whisperleaf, --font-accent) on the four short headings
 * DESIGN.md names it for (Equoria-a6176), and not on their neighbours.
 *
 * Real components. jsdom loads no stylesheet, so each heading's class is checked
 * on the element and that class's rule is read from the stylesheet.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { describe, it, expect, afterEach } from 'vitest';
import { FirstVisitCard } from '@/pages/stable/FirstVisitCard';
import TraitDiscovery from '@/pages/horse-detail/genetics/TraitDiscovery';
import { PlayerShelf } from '@/pages/tack-shop/PlayerShelf';
import StudSaleTab from '@/pages/horse-detail/StudSaleTab';
import DisciplinesTab from '@/pages/horse-detail/DisciplinesTab';
import type { Horse } from '@/pages/horse-detail/HorseDetailPageTypes';

const srcDir = path.resolve(__dirname, '../../../..');

/** The declarations of the rule written for exactly this selector. */
function ruleFor(file: string, selector: string): string {
  const css = readFileSync(path.join(srcDir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  return rules
    .filter(([, selectors]) => selectors.split(',').some((one) => one.trim() === selector))
    .map(([, , body]) => body)
    .join('\n');
}

const namesAccent = /font(-family)?:[^;]*var\(--font-accent\)/;

const horse = { id: 1, name: 'Comet', ageYears: 5, disciplineScores: { dressage: 4 } };

let client: QueryClient;

function show(ui: React.ReactNode) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

const heading = (name: string) => screen.getByRole('heading', { name });

afterEach(() => {
  cleanup();
  client.clear();
  window.sessionStorage.clear();
});

describe('Whisperleaf headings (Equoria-a6176)', () => {
  it('sets "Your Adventure Begins"', () => {
    show(<FirstVisitCard isNewPlayer onDismissed={() => {}} />);
    expect(heading('Your Adventure Begins')).toHaveClass('first-visit__title--begins');
    expect(ruleFor('pages/stable/stablePage.css', '.first-visit__title--begins')).toMatch(
      namesAccent
    );
  });

  it('leaves "Getting Started", the same heading on later visits', () => {
    window.sessionStorage.setItem('equoria-day1', '1');
    show(<FirstVisitCard isNewPlayer={false} onDismissed={() => {}} />);
    expect(heading('Getting Started')).not.toHaveClass('first-visit__title--begins');
    expect(ruleFor('pages/stable/stablePage.css', '.first-visit__title')).not.toMatch(namesAccent);
  });

  it('sets "Trait Discovery"', () => {
    show(
      <TraitDiscovery
        revealed={[]}
        dormant={[]}
        hiddenCount={0}
        glowTokens={new Set()}
        normalize={(value) => value}
        onSelect={() => {}}
      />
    );
    expect(heading('Trait Discovery')).toHaveClass('trait-discovery__heading');
    // Written with both classes, so it wins over .horse-page-title in either load order.
    expect(
      ruleFor('styles/traitDiscovery.css', '.horse-page-title.trait-discovery__heading')
    ).toMatch(namesAccent);
  });

  it('sets "Made by players"', () => {
    show(<PlayerShelf />);
    expect(heading('Made by players')).toHaveClass('player-shelf__title');
    const rule = ruleFor('styles/shopShelf.css', '.player-shelf__title');
    expect(rule).toMatch(namesAccent);
    expect(rule).not.toMatch(/letter-spacing/);
  });

  it('sets "Stud & Sale"', () => {
    show(
      <StudSaleTab
        horse={horse as unknown as Horse}
        onListForSale={() => {}}
        onDelist={() => {}}
        isDelisting={false}
      />
    );
    expect(heading('Stud & Sale')).toHaveClass('stud-sale-heading');
    expect(ruleFor('styles/studBreeding.css', '.horse-page-title.stud-sale-heading')).toMatch(
      namesAccent
    );
  });

  it('leaves every other horse tab heading', () => {
    show(<DisciplinesTab horse={horse as unknown as Horse} />);
    expect(heading('Training Scores')).not.toHaveClass('trait-discovery__heading');
    expect(heading('Training Scores')).not.toHaveClass('stud-sale-heading');
    expect(ruleFor('styles/horsePage.css', '.horse-page-title')).not.toMatch(namesAccent);
  });
});
