/**
 * My Club: the running President vote and the past ones (Equoria-wy2jn).
 *
 * Nobody starts a vote by hand (Q-DESK-1002). A run-off is between the tied candidates, so it has
 * no control to stand. A member who has voted sees their choice until that candidate leaves.
 *
 * Boundary-level: the real hooks through the real api-client; only the network is stubbed (MSW).
 */

import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { MemoryRouter, MockAuthProvider } from '@/test/utils';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/test/msw/server';
import ClubsPage from '../ClubsPage';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const CLUBS = `${base}/api/v1/clubs`;

const club = {
  id: 101,
  name: 'Silver Bit',
  type: 'discipline',
  category: 'Dressage',
  description: 'For lovers of dressage.',
  memberCount: 3,
  createdAt: '2026-01-01T00:00:00Z',
  leader: { id: 'user-9', username: 'clublead' },
};
const monthlyVote = {
  id: 7,
  clubId: 101,
  position: 'President',
  status: 'open',
  startsAt: '2027-01-01T05:09:00.000Z',
  // Midnight Eastern as 8 January begins: the 7th is the last day.
  endsAt: '2027-01-08T05:00:00.000Z',
  runoffOfId: null,
};
// Opened by the count at 00:03 and ending at 00:03 a day later.
const runoffVote = {
  ...monthlyVote,
  startsAt: '2027-01-08T05:03:00.000Z',
  endsAt: '2027-01-09T05:03:00.000Z',
  runoffOfId: 6,
};
const ada = { id: 55, user: { id: 'u-4', username: 'Ada' }, statement: 'More shows', voteCount: 1 };
const bea = { id: 56, user: { id: 'u-5', username: 'Bea' }, statement: '', voteCount: 0 };
const notVoted = { votedCandidateId: null, standing: false };

interface Stubs {
  role?: 'president' | 'member';
  elections?: unknown[];
  candidates?: () => unknown[];
  viewer?: () => unknown;
}

function stubClub({ role = 'member', elections = [], candidates, viewer }: Stubs = {}) {
  server.use(
    http.get(CLUBS, () => HttpResponse.json({ clubs: [club] })),
    http.get(`${CLUBS}/mine`, () =>
      HttpResponse.json({
        memberships: [{ id: 1, club, role, joinedAt: '2026-02-01T00:00:00Z' }],
      })
    ),
    http.get(`${CLUBS}/101/elections`, () => HttpResponse.json({ elections })),
    http.get(`${CLUBS}/elections/7/results`, () =>
      HttpResponse.json({
        election: elections[0],
        candidates: candidates ? candidates() : [ada, bea],
        viewer: viewer ? viewer() : notVoted,
      })
    )
  );
}

async function openMyClubTab() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={qc}>
      <MockAuthProvider userOverrides={{ id: '3', username: 'ClubTester' }}>
        <MemoryRouter initialEntries={['/clubs']}>
          <ClubsPage />
        </MemoryRouter>
      </MockAuthProvider>
    </QueryClientProvider>
  );
  await user.click(await screen.findByTestId('tab-my-club'));
  return { user, view, tab: await screen.findByTestId('my-club-tab') };
}

const openVote = async () => {
  const { user, view } = await openMyClubTab();
  const card = await screen.findByTestId('election-7');
  await within(card).findByText('Ada');
  return { user, view, card };
};

afterEach(() => {
  vi.useRealTimers();
});

describe('the running President vote', () => {
  it('names the vote, its last day, the candidates and what they said', async () => {
    stubClub({ elections: [monthlyVote] });
    const { card } = await openVote();

    expect(card).toHaveTextContent('President vote');
    expect(card).toHaveTextContent(/Last day to vote: Thursday,? 7 January/);
    expect(card).toHaveTextContent('More shows');
    expect(card).toHaveTextContent('1 vote');
    expect(card).not.toHaveTextContent('1 votes');
    expect(within(card).getByRole('button', { name: 'Stand for president' })).toBeInTheDocument();
    expect(within(card).getAllByRole('button', { name: 'Vote' })).toHaveLength(2);
  });

  it('offers no way to stand in a run-off, and says it is one', async () => {
    stubClub({ elections: [runoffVote] });
    const { card } = await openVote();

    expect(card).toHaveTextContent('Run-off');
    expect(card).toHaveTextContent(/Last day to vote: Friday,? 8 January/);
    expect(within(card).queryByRole('button', { name: /stand|nominat/i })).not.toBeInTheDocument();
  });

  it('says nobody is left when every candidate has left a run-off', async () => {
    stubClub({ elections: [runoffVote], candidates: () => [] });
    await openMyClubTab();
    const card = await screen.findByTestId('election-7');

    expect(
      await within(card).findByText('Nobody is left to vote for in this run-off.')
    ).toBeInTheDocument();
    expect(card).not.toHaveTextContent(/no candidates yet/i);
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
  });

  it.each(['president', 'member'] as const)('gives a %s no way to start a vote', async (role) => {
    stubClub({ role });
    const { tab } = await openMyClubTab();

    await within(tab).findByText(/next president vote opens/i);
    expect(
      within(tab).queryByRole('button', { name: /start|call|open (a )?(vote|election)/i })
    ).not.toBeInTheDocument();
  });

  it('gives the date of the next vote when none is open', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // Already January in London, still 31 December in the game's Eastern time.
    vi.setSystemTime(new Date('2027-01-01T02:00:00Z'));
    stubClub();
    const { tab } = await openMyClubTab();

    expect(
      await within(tab).findByText('The next President vote opens on 1 January.')
    ).toBeInTheDocument();
  });

  it('shows the choice after voting, and the Vote buttons again if that candidate leaves', async () => {
    let standing = [ada, bea];
    let votedFor: number | null = null;
    stubClub({
      elections: [monthlyVote],
      candidates: () => standing,
      viewer: () => ({ votedCandidateId: votedFor, standing: false }),
    });
    server.use(
      http.post(`${CLUBS}/elections/7/vote`, async ({ request }) => {
        votedFor = ((await request.json()) as { candidateId: number }).candidateId;
        return HttpResponse.json({ success: true });
      })
    );
    const { user, view, card } = await openVote();

    await user.click(within(card).getAllByRole('button', { name: 'Vote' })[0]);

    expect(await within(card).findByText('You voted for Ada.')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Vote' })).not.toBeInTheDocument();

    // Ada leaves: the server drops the vote, and the page offers it again.
    standing = [bea];
    votedFor = null;
    view.unmount();
    await openMyClubTab();
    const fresh = await screen.findByTestId('election-7');
    expect(await within(fresh).findByRole('button', { name: 'Vote' })).toBeInTheDocument();
    expect(fresh).not.toHaveTextContent('You voted for');
  });

  it('does not offer standing again to a member who already stands', async () => {
    stubClub({
      elections: [monthlyVote],
      viewer: () => ({ votedCandidateId: null, standing: true }),
    });
    const { card } = await openVote();

    expect(card).toHaveTextContent('You are standing in this vote.');
    expect(within(card).queryByRole('button', { name: /stand/i })).not.toBeInTheDocument();
  });
});

const line = (
  electionId: number,
  month: string,
  winnerName: string | null,
  votes: number | null,
  runoff = false
) => ({ electionId, month, winnerName, votes, runoff });

const pageOf = (results: unknown[], nextCursor: string | null = null) =>
  HttpResponse.json({ results, pageInfo: { nextCursor, hasMore: nextCursor !== null } });

describe('past President votes', () => {
  const pastVotes = () => screen.findByTestId('club-101-past-votes');

  it('lists one plain line per monthly vote', async () => {
    stubClub();
    server.use(
      http.get(`${CLUBS}/101/vote-results`, () =>
        pageOf([
          line(4, '2027-04', null, null, true),
          line(3, '2027-03', null, null),
          line(2, '2027-02', 'Bea', 1, true),
          line(1, '2027-01', 'Ada', 3),
        ])
      )
    );
    await openMyClubTab();
    const past = await pastVotes();

    const rows = await within(past).findAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'April 2027Nobody was left in the run-off, so the president of Silver Bit stayed.',
      'March 2027No votes, so the president of Silver Bit stayed.',
      'February 2027Bea won the run-off with 1 vote.',
      'January 2027Ada won with 3 votes.',
    ]);
  });

  it('never says a president stayed in a month the club had none (Equoria-nsgsk)', async () => {
    stubClub();
    server.use(
      http.get(`${CLUBS}/101/vote-results`, () =>
        pageOf([
          { ...line(2, '2027-02', null, null, true), presidentStayed: false },
          { ...line(1, '2027-01', null, null), presidentStayed: false },
        ])
      )
    );
    await openMyClubTab();

    const rows = await within(await pastVotes()).findAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      'February 2027Nobody was left in the run-off, so nobody was elected.',
      'January 2027No votes, so nobody was elected.',
    ]);
  });

  it('shows loading, not "none", while the past votes are on their way', async () => {
    stubClub();
    server.use(
      http.get(`${CLUBS}/101/vote-results`, async () => {
        await delay(150);
        return pageOf([line(1, '2027-01', 'Ada', 3)]);
      })
    );
    await openMyClubTab();
    const past = await pastVotes();

    expect(past).not.toHaveTextContent('No President vote has finished yet.');
    expect(await within(past).findByText('Ada won with 3 votes.')).toBeInTheDocument();
  });

  it('shows a failure with a retry, never as "none", and recovers', async () => {
    stubClub();
    let failing = true;
    server.use(
      http.get(`${CLUBS}/101/vote-results`, () =>
        failing
          ? HttpResponse.json({ success: false, message: 'RAW-SERVER-TEXT' }, { status: 500 })
          : pageOf([line(1, '2027-01', 'Ada', 3)])
      )
    );
    const { user } = await openMyClubTab();
    const past = await pastVotes();

    const retry = await within(past).findByRole('button', { name: /try again/i });
    expect(past).not.toHaveTextContent('No President vote has finished yet.');
    expect(document.body).not.toHaveTextContent('RAW-SERVER-TEXT');
    failing = false;
    await user.click(retry);

    expect(await within(past).findByText('Ada won with 3 votes.')).toBeInTheDocument();
  });

  it('says none has finished only after the server says so', async () => {
    stubClub();
    server.use(http.get(`${CLUBS}/101/vote-results`, () => pageOf([])));
    await openMyClubTab();

    expect(
      await within(await pastVotes()).findByText('No President vote has finished yet.')
    ).toBeInTheDocument();
  });

  it('reads on past the first page by the cursor the server issued', async () => {
    stubClub();
    server.use(
      http.get(`${CLUBS}/101/vote-results`, ({ request }) =>
        new URL(request.url).searchParams.get('cursor') === 'older'
          ? pageOf([line(1, '2027-01', 'Ada', 3)])
          : pageOf([line(2, '2027-02', 'Bea', 2)], 'older')
      )
    );
    const { user } = await openMyClubTab();
    const past = await pastVotes();

    await user.click(await within(past).findByRole('button', { name: 'Show more past votes' }));

    expect(await within(past).findByText('Ada won with 3 votes.')).toBeInTheDocument();
    expect(within(past).getByText('Bea won with 2 votes.')).toBeInTheDocument();
    expect(within(past).queryByRole('button', { name: /show more/i })).not.toBeInTheDocument();
  });
});
