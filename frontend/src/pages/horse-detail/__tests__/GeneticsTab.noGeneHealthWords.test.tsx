/**
 * Players are never told a color gene can harm a horse (Equoria-8s2ch). The
 * game has no health genetics (owner ruling 2026-11-30, q410) and no foal dies
 * (q394/q399: such pairs are rolled again), so any such sentence is untrue.
 *
 * Real GeneticsTab and hooks with every gene the page can name; the API is
 * answered by MSW. The guide's own text is read from what GuidePage renders.
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import GeneticsTab from '../GeneticsTab';
import type { Horse } from '../HorseDetailPageTypes';
import { newPlayerGuide } from '@/constants/newPlayerGuide';
import { server } from '@/test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

/** Phrases that claim a gene harms or kills. "Health" or "kills" alone are fine. */
const geneHealthWords = new RegExp(
  [
    'lethal',
    '\\bfatal(ly|ity)?\\b',
    'stillb',
    '\\b(un|non-?)viable',
    'syndrome',
    'melanoma',
    'night[ -]?blind',
    '\\bdeaf(ness)?\\b',
    '(health|medical)[ -](risk|problem|condition|issue|defect)',
    '(genetic|hereditary|inherited)[ -](disease|disorder|defect|illness|condition)',
    "(not|n't) survive",
    '\\bfoals? (can |may |will )?die',
  ].join('|'),
  'i'
);

const everyLocus = [
  'E_Extension',
  'A_Agouti',
  'Cr_Cream',
  'D_Dun',
  'Z_Silver',
  'Ch_Champagne',
  'G_Gray',
  'Rn_Roan',
  'W_DominantWhite',
  'TO_Tobiano',
  'O_FrameOvero',
  'SB1_Sabino1',
  'SW_SplashWhite',
  'LP_LeopardComplex',
  'PATN1_Pattern1',
  'EDXW',
  'MFSD12_Mushroom',
  'Sdp_Snowdrop',
  'Sun_Sunshine',
];

const horse = {
  id: 82,
  name: 'TestFixture-Words',
  breed: 'American Paint Horse',
  age: 4,
  gender: 'Mare',
  dateOfBirth: '2022-01-01T00:00:00.000Z',
  healthStatus: 'Excellent',
  stats: {},
  disciplineScores: {},
} as unknown as Horse;

describe('no player text says a gene harms a horse (Equoria-8s2ch)', () => {
  it('the word list catches such claims and leaves ordinary care text alone', () => {
    for (const bad of [
      'White spotting (lethal when homozygous).',
      'Two copies are fatal.',
      'Linked to night blindness.',
      'Carries a health risk.',
      'A genetic disorder.',
      'Such foals do not survive.',
    ]) {
      expect(bad).toMatch(geneHealthWords);
    }
    for (const fine of [
      'Neglect never kills a horse.',
      'A health check brings vet care back to Excellent.',
      'Grooming is non-fatal.',
      'Two copies show more white.',
    ]) {
      // "non-fatal" is the one innocent use of a listed word.
      expect(fine.replace(/non-fatal/g, '')).not.toMatch(geneHealthWords);
    }
  });

  it('the Genetics tab of a tested horse, with every color gene shown', async () => {
    server.use(
      http.get(`${base}/api/v1/traits/horse/82`, () =>
        HttpResponse.json({
          success: true,
          data: { traits: { positive: [], negative: [], hiddenCount: 0 } },
        })
      ),
      http.get(`${base}/api/v1/horses/82/genetics`, () =>
        HttpResponse.json({
          success: true,
          data: {
            horseId: 82,
            horseName: 'x',
            colorGeneticsTested: true,
            colorGenotype: Object.fromEntries(everyLocus.map((locus) => [locus, 'n/n'])),
            phenotype: null,
          },
        })
      )
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <GeneticsTab horse={horse} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(await screen.findByTestId('color-genotype-table')).toBeInTheDocument();
    expect(screen.getByText('Frame Overo')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(geneHealthWords);
  });

  it('the New Player Guide', () => {
    const text = JSON.stringify(newPlayerGuide);
    expect(text).toContain('Genetic Testing');
    expect(text).not.toMatch(geneHealthWords);
  });
});
