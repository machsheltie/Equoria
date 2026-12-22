/**
 * The rosettes on the stall wall (Equoria-mz0at.12): one for each kind of ribbon
 * the horse has won, a bare peg for the rest. Real hooks and apiClient; MSW only
 * at the HTTP boundary, in the backend's response shape.
 */

import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import OwnShowRecord from '../ShowRecordLine';
import { OwnStallRosettes, StallRosettes } from '../StallRosettes';

const colors = ['gold', 'blue', 'red', 'yellow'];
const hung = () => colors.filter((color) => screen.queryByTestId(`stall-rosette-${color}`));

describe('StallRosettes', () => {
  it('hangs blue for wins, red for seconds, yellow for thirds, each with its count', () => {
    render(<StallRosettes record={{ wins: 4, secondPlaces: 3, thirdPlaces: 1 }} hasTitle />);
    expect(screen.getByTestId('stall-rosette-blue')).toHaveTextContent('4');
    expect(screen.getByTestId('stall-rosette-red')).toHaveTextContent('3');
    expect(screen.getByTestId('stall-rosette-yellow')).toHaveTextContent('1');
    expect(screen.getByTestId('stall-rosette-gold')).toHaveTextContent('');
  });

  it('leaves the peg bare at zero, when unknown, and without a title', () => {
    render(
      <StallRosettes record={{ wins: 0, secondPlaces: 2, thirdPlaces: null }} hasTitle={false} />
    );
    expect(hung()).toEqual(['red']);
    for (const color of colors)
      expect(screen.getByTestId(`stall-peg-${color}`)).toBeInTheDocument();
  });

  it('writes 99+ above ninety-nine', () => {
    render(
      <StallRosettes record={{ wins: 99, secondPlaces: 100, thirdPlaces: 0 }} hasTitle={false} />
    );
    expect(screen.getByTestId('stall-rosette-blue').textContent).toBe('99');
    expect(screen.getByTestId('stall-rosette-red').textContent).toBe('99+');
  });

  it('is silent to a screen reader', () => {
    render(<StallRosettes record={{ wins: 4 }} hasTitle />);
    expect(screen.getByTestId('stall-rosettes')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('OwnStallRosettes', () => {
  const statistics = {
    totalCompetitions: 12,
    wins: 4,
    secondPlaces: 0,
    thirdPlaces: 1,
    top3Finishes: 5,
    winRate: 33.33,
    totalPrizeMoney: 12500,
    averagePlacement: 2.5,
    bestPlacement: 1,
  };

  const renderWall = () =>
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <OwnShowRecord horseId={41} />
        <OwnStallRosettes horseId={41} hasTitle={false} />
      </QueryClientProvider>
    );

  it('agrees with the show record line, from the same single read', async () => {
    let reads = 0;
    server.use(
      http.get('*/api/v1/horses/:horseId/competition-history', () => {
        reads += 1;
        return HttpResponse.json({
          horseId: 41,
          horseName: 'Comet',
          statistics,
          competitions: [],
          pageInfo: { nextCursor: null, hasMore: false },
        });
      })
    );
    renderWall();
    expect(hung()).toEqual([]);
    expect(await screen.findByTestId('stall-rosette-blue')).toHaveTextContent('4');
    expect(screen.getByTestId('record-placings')).toHaveTextContent('4/0/1');
    expect(hung()).toEqual(['blue', 'yellow']);
    expect(reads).toBe(1);
  });

  it('hangs nothing when the record cannot be read', async () => {
    server.use(
      http.get('*/api/v1/horses/:horseId/competition-history', () =>
        HttpResponse.json({ success: false }, { status: 500 })
      )
    );
    renderWall();
    expect(await screen.findByTestId('record-results-error')).toBeInTheDocument();
    expect(hung()).toEqual([]);
  });
});
