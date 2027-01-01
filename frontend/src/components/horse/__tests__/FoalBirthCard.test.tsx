/**
 * The foal birth card (Equoria-c72yq; owner ruling Q-DESK-858 A). Real
 * FoalBirthCard, real useFoalBirthCard, real apiClient; only the HTTP boundary
 * is stubbed with MSW, in the shape of GET /api/v1/horses/:id/birth-card and
 * POST /api/v1/horses/:id/birth-card/dismiss.
 */

import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import FoalBirthCard from '../FoalBirthCard';
import type { FoalBirthCardData } from '@/hooks/api/useFoalBirthCard';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const horseId = 412;

const card: FoalBirthCardData = {
  imageUrl: null,
  sex: 'Mare',
  colorName: 'Bay',
  markings: { faceMarking: 'star', legMarkings: { frontLeft: 'sock' } },
  sire: { name: 'Orion' },
  dam: { name: 'Vesper' },
  traits: [{ name: 'Brave' }],
};

// Dismissals the player recorded (POST .../dismiss), reset by each serve().
const dismissals: number[] = [];

function serve(responses: Array<FoalBirthCardData | null>) {
  const asked: number[] = [];
  dismissals.length = 0;
  server.use(
    http.get(`${base}/api/v1/horses/${horseId}/birth-card`, () => {
      asked.push(1);
      const next = responses[Math.min(asked.length - 1, responses.length - 1)];
      return HttpResponse.json({ success: true, data: { card: next } });
    }),
    http.post(`${base}/api/v1/horses/${horseId}/birth-card/dismiss`, () => {
      dismissals.push(1);
      return HttpResponse.json({ success: true, data: { dismissed: true } });
    })
  );
  return asked;
}

function renderCard(eligible = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = (
    <QueryClientProvider client={client}>
      <FoalBirthCard horseId={horseId} breed="Thoroughbred" eligible={eligible} />
    </QueryClientProvider>
  );
  const view = render(ui);
  return { ...view, ui };
}

describe('FoalBirthCard', () => {
  it('shows exactly the five items on a first open', async () => {
    serve([card]);
    renderCard();
    const dialog = await screen.findByRole('dialog', { name: 'A foal is born' });
    const portrait = within(dialog).getByRole('img', { name: 'The new foal' });
    expect(portrait).toBeInTheDocument();
    // The whole foal, nose included (Equoria-3tg70).
    expect(portrait.closest('.horse-picture')).not.toBeNull();
    expect(screen.getByTestId('foal-birth-card-sex')).toHaveTextContent('Mare');
    expect(screen.getByTestId('foal-birth-card-coat')).toHaveTextContent('Bay');
    expect(screen.getByTestId('foal-birth-card-markings')).toHaveTextContent(/star/i);
    expect(screen.getByTestId('foal-birth-card-sire')).toHaveTextContent('Orion');
    expect(screen.getByTestId('foal-birth-card-dam')).toHaveTextContent('Vesper');
    expect(screen.getByTestId('foal-birth-card-traits')).toHaveTextContent('Brave');
    // Nothing about odds, genes or what is still hidden.
    expect(dialog.textContent ?? '').not.toMatch(/odds|genotype|probab|hidden|%/i);
  });

  // Q-DESK-1088 A (Equoria-lzj11): the same words as the horse page.
  it('names the coat with its shade and the white pattern that shows', async () => {
    serve([{ ...card, colorName: 'Chestnut', shade: 'dark', whitePattern: 'Sabino' }]);
    renderCard();
    expect(await screen.findByTestId('foal-birth-card-coat')).toHaveTextContent(
      'Dark Chestnut Sabino'
    );
  });

  // Equoria-8om7v: the shape the server sends for a really born foal.
  const noLegs = { frontLeft: 'none', frontRight: 'none', hindLeft: 'none', hindRight: 'none' };
  const noTags = {
    advancedMarkings: {
      bloodyShoulderPresent: false,
      snowflakePresent: false,
      frostPresent: false,
      bodyWhitePresent: false,
      sparseManeTailPresent: false,
    },
    modifiers: { isSooty: false, isFlaxen: false, hasPangare: false, isRabicano: false },
  };

  it('names every marking the foal has in player words', async () => {
    serve([
      {
        ...card,
        markings: {
          faceMarking: 'blaze',
          legMarkings: { ...noLegs, frontLeft: 'sock', hindRight: 'stocking' },
          advancedMarkings: {
            bloodyShoulderPresent: true,
            snowflakePresent: true,
            frostPresent: true,
            bodyWhitePresent: true,
            sparseManeTailPresent: true,
          },
          modifiers: { isSooty: true, isFlaxen: true, hasPangare: true, isRabicano: true },
        },
      },
    ]);
    renderCard();
    await screen.findByTestId('foal-birth-card');
    const row = screen.getByTestId('foal-birth-card-markings');
    expect(row).toHaveTextContent('Face: Blaze');
    expect(row).toHaveTextContent('Legs: FL: Sock, FR: None, HL: None, HR: Stocking');
    for (const label of [
      'Bloody Shoulder',
      'Snowflake',
      'Frost',
      'Body White',
      'Sparse mane and tail',
      'Sooty',
      'Flaxen',
      'Pangare',
      'Rabicano',
    ]) {
      expect(within(row).getByText(label)).toBeInTheDocument();
    }
    // No stored key reaches the player.
    expect(row.textContent ?? '').not.toMatch(/Present|isSooty|isFlaxen|hasPangare|isRabicano/);
  });

  it('shows no marking for a foal born without any', async () => {
    serve([{ ...card, markings: { faceMarking: 'none', legMarkings: noLegs, ...noTags } }]);
    renderCard();
    await screen.findByTestId('foal-birth-card');
    const row = screen.getByTestId('foal-birth-card-markings');
    expect(row).toHaveTextContent('Face: None');
    expect(row).toHaveTextContent('Legs: FL: None, FR: None, HL: None, HR: None');
    expect(screen.queryByTestId('markings-advanced')).not.toBeInTheDocument();
    expect(screen.queryByTestId('markings-modifiers')).not.toBeInTheDocument();
  });

  it('leaves the traits row out for a foal that shows none at birth', async () => {
    serve([{ ...card, traits: [] }]);
    renderCard();
    await screen.findByTestId('foal-birth-card');
    expect(screen.queryByTestId('foal-birth-card-traits')).not.toBeInTheDocument();
  });

  // Equoria-8xxnf.16.4 (Q-DESK-1012 A): the server's hair words, after Markings.
  it('shows each hair line in order between Markings and Sire', async () => {
    serve([
      {
        ...card,
        hairLines: [
          { label: 'Mane', value: 'Long, thick' },
          { label: 'Tail', value: 'Medium length, full' },
          { label: 'Feathering', value: 'Heavy' },
        ],
      },
    ]);
    renderCard();
    const dialog = await screen.findByRole('dialog', { name: 'A foal is born' });
    const terms = within(dialog)
      .getAllByRole('term')
      .map((dt) => dt.textContent);
    expect(terms).toEqual([
      'Sex',
      'Coat',
      'Markings',
      'Mane',
      'Tail',
      'Feathering',
      'Sire',
      'Dam',
      'Shows at birth',
    ]);
    const definitions = within(dialog)
      .getAllByRole('definition')
      .map((dd) => dd.textContent);
    expect(definitions.slice(3, 6)).toEqual(['Long, thick', 'Medium length, full', 'Heavy']);
  });

  it.each([
    ['no list', undefined],
    ['an empty list', []],
  ])('adds no row when the card carries %s', async (_what, hairLines) => {
    serve([{ ...card, hairLines }]);
    renderCard();
    const dialog = await screen.findByRole('dialog', { name: 'A foal is born' });
    const terms = within(dialog)
      .getAllByRole('term')
      .map((dt) => dt.textContent);
    expect(terms).toEqual(['Sex', 'Coat', 'Markings', 'Sire', 'Dam', 'Shows at birth']);
  });

  it('shows nothing when the server says it was already shown', async () => {
    const asked = serve([null]);
    renderCard();
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(screen.queryByTestId('foal-birth-card')).not.toBeInTheDocument();
  });

  it('closes on Continue and does not come back', async () => {
    const user = userEvent.setup();
    const asked = serve([card, null]);
    const { rerender, ui } = renderCard();
    await screen.findByTestId('foal-birth-card');
    await user.click(screen.getByTestId('foal-birth-card-continue'));
    expect(screen.queryByTestId('foal-birth-card')).not.toBeInTheDocument();
    rerender(ui);
    expect(screen.queryByTestId('foal-birth-card')).not.toBeInTheDocument();
    expect(asked).toHaveLength(1);
    await waitFor(() => expect(dismissals).toHaveLength(1));
  });

  it('closes on Escape and records the dismissal', async () => {
    const user = userEvent.setup();
    serve([card]);
    renderCard();
    await screen.findByTestId('foal-birth-card');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('foal-birth-card')).not.toBeInTheDocument());
    await waitFor(() => expect(dismissals).toHaveLength(1));
  });

  it('shows the card again after a reload that happened before dismissing', async () => {
    const user = userEvent.setup();
    // Nothing was dismissed, so the server still holds the card for the reload.
    const asked = serve([card]);
    const first = renderCard();
    await screen.findByTestId('foal-birth-card');
    // Reload: the page unmounts without a dismissal, then opens again.
    first.unmount();
    renderCard();
    await screen.findByTestId('foal-birth-card');
    expect(asked).toHaveLength(2);
    expect(dismissals).toHaveLength(0);
    await user.click(screen.getByTestId('foal-birth-card-continue'));
    await waitFor(() => expect(dismissals).toHaveLength(1));
  });

  it('keeps the card open with a plain retry line when recording the dismissal fails', async () => {
    const user = userEvent.setup();
    const asked = serve([card]);
    // The first dismissal fails at the server; the second one succeeds.
    let attempts = 0;
    server.use(
      http.post(`${base}/api/v1/horses/${horseId}/birth-card/dismiss`, () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json({ success: false, message: 'boom' }, { status: 500 });
        }
        dismissals.push(1);
        return HttpResponse.json({ success: true, data: { dismissed: true } });
      })
    );
    renderCard();
    await screen.findByTestId('foal-birth-card');
    await user.click(screen.getByTestId('foal-birth-card-continue'));

    const retry = await screen.findByTestId('foal-birth-card-retry');
    expect(retry).toHaveTextContent("That didn't go through. Please try again.");
    expect(screen.getByTestId('foal-birth-card')).toBeInTheDocument();
    expect(asked).toHaveLength(1);

    await user.click(screen.getByTestId('foal-birth-card-continue'));
    await waitFor(() => expect(screen.queryByTestId('foal-birth-card')).not.toBeInTheDocument());
    expect(attempts).toBe(2);
    await waitFor(() => expect(dismissals).toHaveLength(1));
  });

  it('never asks for a horse that is not an owned foal', async () => {
    const asked = serve([card]);
    renderCard(false);
    await new Promise((r) => setTimeout(r, 50));
    expect(asked).toHaveLength(0);
    expect(screen.queryByTestId('foal-birth-card')).not.toBeInTheDocument();
  });
});
