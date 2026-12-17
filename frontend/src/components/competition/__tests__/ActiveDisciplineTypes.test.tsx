/**
 * The horse's active discipline types, said in words (Equoria-glwx5, Vol 13 row 9).
 *
 * The horse page and the show entry screen name the kinds of show a horse is
 * currently showing in (0-3), never as "3/3" or any counter. Real components,
 * hook and apiClient; MSW only at the HTTP boundary, in the backend's response
 * shape (GET /api/v1/competition/active-types/:horseId, whose rule is tested
 * against the entry check in the backend's activeDisciplineTypes test).
 */

import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import '@testing-library/jest-dom';
import { describe, it, expect } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw/server';
import { MemoryRouter } from '@/test/utils';
import ActiveDisciplineTypes, { listTypes } from '../ActiveDisciplineTypes';
import CompetitionDetailModal from '../CompetitionDetailModal';
import HorseProfileCard from '@/pages/horse-detail/HorseProfileCard';
import type { Horse } from '@/pages/horse-detail/HorseDetailPageTypes';

function stubTypes(types: string[], horseId = 7) {
  server.use(
    http.get('*/api/v1/competition/active-types/:horseId', ({ params }) => {
      expect(Number(params.horseId)).toBe(horseId);
      return HttpResponse.json({
        success: true,
        data: { horseId, activeDisciplineTypes: types },
      });
    })
  );
}

function renderInto(node: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
    </MemoryRouter>
  );
}

describe('listTypes', () => {
  it('joins in plain English', () => {
    expect(listTypes(['Dressage'])).toBe('Dressage');
    expect(listTypes(['Dressage', 'Racing'])).toBe('Dressage and Racing');
    expect(listTypes(['Dressage', 'Racing', 'Show Jumping'])).toBe(
      'Dressage, Racing and Show Jumping'
    );
  });
});

describe('ActiveDisciplineTypes line', () => {
  it('names all three active types and shows no counter', async () => {
    stubTypes(['Dressage', 'Racing', 'Show Jumping']);
    renderInto(<ActiveDisciplineTypes horseId={7} />);
    const line = await screen.findByTestId('active-discipline-types');
    expect(line).toHaveTextContent('Showing in Dressage, Racing and Show Jumping.');
    expect(line.textContent).not.toMatch(/\d\s*\/\s*\d|\bof 3\b|\b3\b/);
  });

  it('names one type', async () => {
    stubTypes(['Conformation']);
    renderInto(<ActiveDisciplineTypes horseId={7} />);
    expect(await screen.findByTestId('active-discipline-types')).toHaveTextContent(
      'Showing in Conformation.'
    );
  });

  it('says so when the horse is in no show', async () => {
    stubTypes([]);
    renderInto(<ActiveDisciplineTypes horseId={7} />);
    expect(await screen.findByTestId('active-discipline-types')).toHaveTextContent(
      'Not entered in any show yet.'
    );
  });

  it('says nothing when the read fails (the entry check still decides)', async () => {
    server.use(
      http.get('*/api/v1/competition/active-types/:horseId', () =>
        HttpResponse.json({ success: false }, { status: 500 })
      )
    );
    renderInto(<ActiveDisciplineTypes horseId={7} />);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.queryByTestId('active-discipline-types')).not.toBeInTheDocument();
  });
});

describe('where she sees them', () => {
  it('on the horse page, under the show record', async () => {
    stubTypes(['Dressage', 'Racing']);
    server.use(
      http.get('*/api/v1/horses/:horseId/xp', () =>
        HttpResponse.json({ success: true, data: { currentXP: 0 } })
      ),
      http.get('*/api/v1/horses/:horseId/competition-history', () =>
        HttpResponse.json({
          horseId: 7,
          horseName: 'Comet',
          statistics: {},
          competitions: [],
          pageInfo: { nextCursor: null, hasMore: false },
        })
      )
    );
    const horse = {
      id: 7,
      name: 'TestFixture-Comet',
      breed: 'Thoroughbred',
      age: 5,
      gender: 'Mare',
      dateOfBirth: '2021-01-01T00:00:00Z',
      healthStatus: 'Excellent',
      stats: {},
      disciplineScores: {},
      traits: [],
      displayedHealth: 'Good',
      feedHealth: 'Good',
    } as unknown as Horse;
    renderInto(
      <HorseProfileCard
        horse={horse}
        sireName={null}
        isEditing={false}
        editName=""
        onStartEdit={() => {}}
        onCancelEdit={() => {}}
        onChangeEditName={() => {}}
        refetch={() => {}}
      />
    );
    expect(await screen.findByTestId('active-discipline-types')).toHaveTextContent(
      'Showing in Dressage and Racing.'
    );
  });

  it('on the show entry screen, under the horse she picked', async () => {
    stubTypes(['Racing'], 10);
    renderInto(
      <CompetitionDetailModal
        isOpen
        onClose={() => {}}
        competition={{
          id: 1,
          name: 'Spring Grand Prix',
          discipline: 'Show Jumping',
          date: '2026-04-15',
          prizePool: 10000,
          entryFee: 250,
          description: 'A show.',
          currentParticipants: 3,
          entryRequirements: [],
          location: 'Equoria Arena',
        }}
        onEnter={() => {}}
        entryHorses={[{ id: 10, name: 'Starlight' }]}
        selectedHorseId={10}
        onSelectedHorseIdChange={() => {}}
        selectedHorseNote={<ActiveDisciplineTypes horseId={10} />}
      />
    );
    expect(await screen.findByTestId('active-discipline-types')).toHaveTextContent(
      'Showing in Racing.'
    );
  });
});
