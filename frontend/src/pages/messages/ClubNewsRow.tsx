/**
 * Club news rows (Equoria-eg6wa.1): who leads a club has changed, and this player was
 * part of it.
 *
 * `clubVoteWon`: the members voted this player president. `clubPresidencyEnded`: the members
 * voted, and another member took over from this player. `clubLeadershipTransferred`: the last
 * president handed the club to this player.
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
