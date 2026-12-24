/**
 * Club news rows (Equoria-eg6wa.1, Equoria-oxpp5): who leads a club has changed, or this
 * player's vote for president no longer counts.
 *
 * `clubVoteWon`: the members voted this player president. `clubPresidencyEnded`: the members
 * voted, and another member took over from this player. `clubLeadershipTransferred`: the last
 * president handed the club to this player. `clubVoteReopened`: the candidate this player voted
 * for left the club, so they may vote again, unless it was a run-off with nobody else left
 * (`nobodyLeft`).
 */

import React from 'react';
import { Link } from 'react-router';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifShell } from './GameNotifShell';

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

export const ClubNewsRow: React.FC<{ notif: GameNotification }> = ({ notif }) => {
  const p = notif.payload ?? {};
  const club = text(p.clubName) ?? 'your club';
  let title = `You are now president of ${club}`;
  let line = 'The members voted for you.';
  if (notif.type === 'clubPresidencyEnded') {
    title = `${text(p.newPresidentName) ?? 'Another member'} is now president of ${club}`;
    line = 'The members have voted. You are still in the club.';
  } else if (notif.type === 'clubLeadershipTransferred') {
    line = 'The last president handed the club to you.';
  } else if (notif.type === 'clubVoteReopened') {
    const candidate = text(p.candidateName) ?? 'Your candidate';
    if (p.nobodyLeft === true) {
      title = `Nobody is left to vote for in ${club}`;
      line = `${candidate} has left the club, and nobody else is standing in the run-off.`;
    } else {
      title = `You can vote again in ${club}`;
      line = `${candidate} has left the club, so your vote for them does not count.`;
    }
  }
  return (
    <GameNotifShell
      notif={notif}
      iconBg="bg-[var(--role-accent-bg)]"
      emoji="🏛️"
      badgeLabel="Club"
      badgeVariant="default"
      title={
        <Link to="/clubs" className="text-[var(--link-gold)] hover:underline">
          {title}
        </Link>
      }
      body={<p>{line}</p>}
    />
  );
};
