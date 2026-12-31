/** The list side of the Training Grounds (Equoria-dcpyc.11, piece T2). Only HTTP is answered. */

import { useState } from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from '../../../../test/msw/server';
import type { TrainingGroup, TrainingListHorse } from '@/lib/api/trainingGrounds';
import { HorseFinder } from '../HorseFinder';
import { base, clockAt, ok, renderWithClient } from './fixtures';

afterEach(() => {
  vi.useRealTimers();
});

const horse = (id: number, over: Partial<TrainingListHorse> = {}): TrainingListHorse => ({
  id,
  name: `Horse ${id}`,
  breed: 'Arabian',
  ageYears: 3,
  imageUrl: null,
  reason: null,
  reasonKind: null,
  nextEligibleAt: null,
  entered: [],
  ...over,
});

const rows: Record<TrainingGroup, TrainingListHorse[]> = {
  ready: [horse(1, { entered: ['Dressage', 'Eventing'] }), horse(2)],
  trained: [horse(3, { reasonKind: 'trained', nextEligibleAt: '2031-03-09T20:30:00.000Z' })],
  noTrainer: [horse(4, { reasonKind: 'noTrainer', reason: 'long words' })],
  ineligible: [
    horse(5, { reasonKind: 'underAge', reason: 'Under 3' }),
    horse(6, { reasonKind: 'badHealth', reason: 'long words' }),
  ],
};

/** Answers as the server does, a second page for Ready; records each search. */
function serveList() {
  const asked: string[] = [];
  server.use(
    http.get(`${base}/api/v1/training-grounds`, ({ request }) => {
      const params = new URL(request.url).searchParams;
      asked.push(params.toString());
      const group = (params.get('group') ?? 'ready') as TrainingGroup;
      const page = Number(params.get('page') ?? 1);
      const more = group === 'ready' && !params.get('find');
      const horses = params.get('find') ? [] : page === 2 ? [horse(51)] : rows[group];
      return ok({
        counts: { ready: 32, trained: 132, noTrainer: 18, ineligible: 34 },
        total: horses.length,
        page,
        totalPages: more ? 2 : 1,
        horses,
      });
    })
  );
  return asked;
}

const onPick = vi.fn();

function Finder({ note }: { note?: string }) {
  const [group, setGroup] = useState<TrainingGroup>('ready');
  return (
    <HorseFinder
      group={group}
      onGroupChange={setGroup}
      selectedId={1}
      onPick={onPick}
      note={note}
    />
  );
}

const list = () => screen.getByRole('list', { name: 'Horses' });
const row = (name: RegExp) => screen.findByRole('button', { name });

describe('the horse list', () => {
  it('counts each group, marks the open horse and names the entries', async () => {
    serveList();
    renderWithClient(<Finder note="Horse 2 · Dressage · 10 → 15" />);
    const first = await row(/Horse 1/);
    expect(screen.getByRole('heading', { name: 'Training Grounds' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ready 32' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'No trainer 18' })).toBeInTheDocument();
    expect(first).toHaveAttribute('aria-pressed', 'true');
    expect(within(first).getByText('Arabian · 3 yrs')).toBeInTheDocument();
    expect(within(first).getByText('Dressage')).toBeInTheDocument();
    expect(within(first).getByText('Eventing')).toBeInTheDocument();
    expect(await row(/Horse 2/)).toHaveTextContent('No entries');
    expect(screen.getByRole('status')).toHaveTextContent('Horse 2 · Dressage · 10 → 15');
    await userEvent.click(await row(/Horse 2/));
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
  });

  it('adds the next page only when asked', async () => {
    serveList();
    renderWithClient(<Finder />);
    await userEvent.click(await screen.findByRole('button', { name: 'Show more horses' }));
    expect(await row(/Horse 51/)).toBeInTheDocument();
    expect(within(list()).getAllByRole('button')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Show more horses' })).not.toBeInTheDocument();
  });

  it('gives each group its reason, in few words', async () => {
    // The Wednesday before: the day is near enough for its weekday alone.
    clockAt('2031-03-05T17:00:00Z');
    serveList();
    renderWithClient(<Finder />);
    await row(/Horse 1/);
    await userEvent.click(screen.getByRole('button', { name: 'Trained 132' }));
    expect(await row(/Horse 3/)).toHaveTextContent('Ready Sun · 4:30 pm ET');
    await userEvent.click(screen.getByRole('button', { name: 'No trainer 18' }));
    expect(await row(/Horse 4/)).toHaveTextContent('No trainer');
    await userEvent.click(screen.getByRole('button', { name: 'Ineligible 34' }));
    expect(await row(/Horse 5/)).toHaveTextContent('Under 3');
    expect(await row(/Horse 6/)).toHaveTextContent('Bad health');
    expect(screen.queryByText('long words')).not.toBeInTheDocument();
  });

  it('asks the server for a name and for entered horses, and says when none match', async () => {
    const asked = serveList();
    renderWithClient(<Finder />);
    await row(/Horse 1/);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Entered in shows' }));
    await waitFor(() => expect(asked.at(-1)).toContain('entered=true'));
    await userEvent.type(screen.getByRole('searchbox', { name: 'Find a horse by name' }), 'zed');
    expect(await screen.findByText('No horses match this search in Ready.')).toBeInTheDocument();
    expect(asked.at(-1)).toContain('find=zed');
    // Not one read for each letter.
    expect(asked.filter((query) => query.includes('find='))).toHaveLength(1);
  });

  it('keeps the error with a way to try again, and says an empty stable', async () => {
    server.use(
      http.get(`${base}/api/v1/training-grounds`, () =>
        HttpResponse.json({ success: false }, { status: 500 })
      )
    );
    renderWithClient(<Finder />);
    const retry = await screen.findByRole('button', { name: 'Try Again' });
    server.resetHandlers();
    await userEvent.click(retry);
    expect(await screen.findByText('You have no horses to train yet.')).toBeInTheDocument();
  });

  it('reads again when the week of a listed horse ends while the page is open', async () => {
    const due = Date.now() + 100;
    let reads = 0;
    server.use(
      http.get(`${base}/api/v1/training-grounds`, () => {
        reads += 1;
        const still = Date.now() < due;
        const horses = still
          ? [horse(3, { reasonKind: 'trained', nextEligibleAt: new Date(due).toISOString() })]
          : [];
        return ok({
          counts: { ready: still ? 0 : 1, trained: horses.length, noTrainer: 0, ineligible: 0 },
          total: horses.length,
          page: 1,
          totalPages: 1,
          horses,
        });
      })
    );
    renderWithClient(<Finder />);
    await row(/Horse 3/);
    expect(
      await screen.findByRole('button', { name: 'Ready 1' }, { timeout: 4000 })
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Horse 3/ })).not.toBeInTheDocument();
    expect(reads).toBe(2);
  });

  it('does not read over and over for a day years off', async () => {
    const asked = serveList();
    renderWithClient(<Finder />);
    await row(/Horse 1/);
    await userEvent.click(screen.getByRole('button', { name: 'Trained 132' }));
    await row(/Horse 3/);
    const reads = asked.length;
    await act(() => new Promise((resolve) => setTimeout(resolve, 150)));
    expect(asked).toHaveLength(reads);
  });

  it('says a re-read that failed, keeping the rows and a way to try again', async () => {
    serveList();
    const { client } = renderWithClient(<Finder />);
    await row(/Horse 1/);
    server.use(
      http.get(`${base}/api/v1/training-grounds`, () =>
        HttpResponse.json({ success: false }, { status: 500 })
      )
    );
    await client.invalidateQueries({ queryKey: ['training'] });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We couldn’t read your horses again.'
    );
    expect(within(list()).getAllByRole('button')).toHaveLength(2);
    serveList();
    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });
});
