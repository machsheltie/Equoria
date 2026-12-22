/**
 * Staff news rows (Equoria-dkqdz).
 *
 * `staffStarGained`: a rider or groom earned a star; the weekly price rises from the next
 * payday. `staffItemRevealed`: one of their hidden strengths, weaknesses or favorite breeds
 * has come to light. The backend names only what was just revealed, by its authored name.
 * The words match the "while you were gone" line (staffNewsLine, backend staff module).
 */

import React from 'react';
import { Link } from 'react-router';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifShell } from './GameNotifShell';

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

export const StaffNewsRow: React.FC<{ notif: GameNotification }> = ({ notif }) => {
  const p = notif.payload ?? {};
  const name = text(p.staffName) ?? 'Your staff member';
  const isRider = p.staffType === 'rider';
  const star = notif.type === 'staffStarGained';
  let line: string;
  if (star) {
    const level = text(p.levelLabel) ?? 'a new level';
    const stars =
      typeof p.stars === 'number' && Number.isInteger(p.stars)
        ? ` (${p.stars} ${p.stars === 1 ? 'star' : 'stars'})`
        : '';
    const price =
      typeof p.weeklyPrice === 'number' && Number.isInteger(p.weeklyPrice)
        ? `The weekly price rises to ${p.weeklyPrice.toLocaleString('en-US')} EQ from the next payday.`
        : 'The weekly price rises from the next payday.';
    line = `${name} earned a star and is now ${level}${stars}. ${price}`;
  } else {
    const note = text(p.itemNote);
    const what = note === 'Favorite' ? 'favorite breed' : (note?.toLowerCase() ?? 'item');
    line = `${name}'s ${what} has come to light: ${text(p.itemLabel) ?? 'something new'}`;
  }
  return (
    <GameNotifShell
      notif={notif}
      iconBg="bg-[var(--role-accent-bg)]"
      emoji={star ? '⭐' : '✨'}
      badgeLabel={star ? 'New Star' : 'Revealed'}
      badgeVariant="default"
      title={
        <Link
          to={isRider ? '/riders' : '/grooms'}
          className="text-[var(--link-gold)] hover:underline"
        >
          {line}
        </Link>
      }
      body={null}
    />
  );
};
