/**
 * What the old Home and the old stable said truly about the horses, on the one stable
 * page (Equoria-7ho8q.6.9). The pages those tests were written for are on no route now.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { card, cards, horse, open, screenIs, serve } from './stablePageHelpers';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const names = (...expected: string[]) =>
  waitFor(() => expect(cards().sort()).toEqual([...expected].sort()));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  screenIs(1440);
});

it('prints nothing of the old trait column, on cards or in the list', async () => {
  serve({ horses: [horse(1, 'Aster', { trait: 'brave' })] });
  open('/');
  await names('Aster');
  expect(document.body).not.toHaveTextContent(/brave/i);
  await userEvent.click(screen.getByRole('button', { name: 'List view' }));
  expect(await screen.findByRole('table')).toHaveTextContent('Aster');
  expect(document.body).not.toHaveTextContent(/brave/i);
});

it('says Ready to Train only where the server lets the horse train', async () => {
  serve({
    horses: [
      horse(1, 'Aster', { displayedHealth: 'Fair' }),
      horse(2, 'Birch', { displayedHealth: 'Bad', feedHealth: 'Bad', lastFedDate: null }),
      horse(3, 'Clover', { sex: 'Filly', ageYears: 1 }),
      horse(4, 'Dune', { ageYears: 23 }),
      horse(5, 'Elm'),
    ],
    trainable: [
      { id: 1, age: 6, canTrain: true },
      { id: 2, age: 6, canTrain: false, ineligibleReason: 'Horse is in Bad health' },
      { id: 3, age: 1, canTrain: false },
      { id: 4, age: 23, canTrain: false },
      { id: 5, age: 6, canTrain: false, ineligibleCode: 'trainerRequired' },
    ],
  });
  open('/');
  await waitFor(() => expect(card('Aster')).toHaveTextContent('Ready to Train'));
  for (const name of ['Birch', 'Clover', 'Dune', 'Elm']) {
    expect(card(name)).not.toHaveTextContent('Ready to Train');
  }
});

it('has the horses past the first 200 the server sends, and finds them', async () => {
  const horses = Array.from({ length: 205 }, (_, i) => horse(i + 1, `Horse ${i + 1}`));
  serve();
  server.use(
    http.get(`${base}/api/v1/horses`, ({ request }) => {
      const isSecond = new URL(request.url).searchParams.get('cursor') === 'page-2';
      return HttpResponse.json({
        success: true,
        data: isSecond ? horses.slice(200) : horses.slice(0, 200),
        pageInfo: { hasMore: !isSecond, nextCursor: isSecond ? null : 'page-2' },
      });
    })
  );
  open('/?search=horse+205');
  await names('Horse 205');
  expect(screen.getByRole('tab', { name: 'All' })).toHaveTextContent('(205)');
});

describe('Refine', () => {
  const four = [
    horse(1, 'Aster', { temperament: 'Calm' }),
    horse(2, 'Birch', {
      sex: 'Filly',
      ageYears: 2,
      breed: { id: 2, name: 'Arabian' },
      temperament: 'Spirited',
      lastFedDate: null,
    }),
    horse(3, 'Cedar', {
      ageYears: 22,
      temperament: 'Calm',
      displayedHealth: 'Good',
      healthStatus: 'Fair',
    }),
    horse(4, 'Dune', { breed: { id: 2, name: 'Arabian' }, temperament: 'Spirited' }),
  ];
  // Tobias rides Aster and no longer rides Cedar; Mira rides Dune.
  const assignments = [1, 3, 4].map((horseId) => ({
    id: horseId,
    riderId: horseId === 4 ? 8 : 7,
    horseId,
    horseName: '',
    riderName: horseId === 4 ? 'Mira' : 'Tobias',
    isActive: horseId !== 3,
  }));

  it('narrows by breed, age, health and care, temperament and rider, together too', async () => {
    const user = userEvent.setup();
    serve({ horses: four, assignments });
    open('/?refine=open');
    await names('Aster', 'Birch', 'Cedar', 'Dune');
    const refine = within(screen.getByRole('region', { name: 'Refine' }));
    const clear = async () => {
      await user.click(refine.getByRole('button', { name: 'Clear All' }));
      await names('Aster', 'Birch', 'Cedar', 'Dune');
    };
    const pick = (label: string, words: RegExp) =>
      user.selectOptions(
        refine.getByLabelText(label),
        within(refine.getByLabelText(label)).getByRole('option', { name: words })
      );

    await pick('Breed', /^Arabian/);
    await names('Birch', 'Dune');
    await clear();
    await user.click(refine.getByRole('radio', { name: 'Under 3' }));
    await names('Birch');
    await user.click(refine.getByRole('radio', { name: '21 and older' }));
    await names('Cedar');
    await clear();
    await user.click(refine.getByRole('radio', { name: 'Needs care' }));
    await names('Birch');
    await clear();
    await user.click(refine.getByRole('radio', { name: 'Fair' }));
    await names('Cedar');
    await clear();
    await pick('Temperament', /^Spirited/);
    await names('Birch', 'Dune');
    await clear();
    await pick('Rider', /^No rider/);
    await names('Birch', 'Cedar');
    await pick('Rider', /^Tobias/);
    await names('Aster');
    await pick('Rider', /^Mira/);
    await names('Dune');
    await pick('Breed', /^Arabian/);
    await names('Dune');
  });
});
