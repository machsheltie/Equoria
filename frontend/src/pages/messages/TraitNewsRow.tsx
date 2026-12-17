/**
 * Trait news rows (owner ruling Q-DESK-863 A, 2026-12-17; Equoria-m4rej).
 *
 * `traitRevealed`: the nightly reveal brought one of a foal's traits to light
 * ("Misty's Brave has come to light"). `traitWindowEnded`: the foal's first 21
 * days are over. The backend names only a trait that has just been revealed,
 * by its authored name; the window-end row names none.
 */

import React from 'react';
import { Link } from 'react-router';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifShell } from './GameNotifShell';

const windowDays = 21;

export const TraitNewsRow: React.FC<{ notif: GameNotification }> = ({ notif }) => {
  const p = notif.payload ?? {};
  const horseName =
    typeof p.horseName === 'string' && p.horseName.trim() !== '' ? p.horseName.trim() : 'Your foal';
  const horseId =
    typeof p.horseId === 'number' && Number.isInteger(p.horseId) && p.horseId > 0
      ? p.horseId
      : null;
  const ended = notif.type === 'traitWindowEnded';
  const traitLabel =
    typeof p.traitLabel === 'string' && p.traitLabel.trim() !== '' ? p.traitLabel.trim() : 'trait';
  const line = ended
    ? `${horseName}'s first ${windowDays} days are over`
    : `${horseName}'s ${traitLabel} has come to light`;
  return (
    <GameNotifShell
      notif={notif}
      iconBg="bg-[var(--role-accent-bg)]"
      emoji={ended ? '🌙' : '✨'}
      badgeLabel={ended ? 'First Days Over' : 'Trait Revealed'}
      badgeVariant="default"
      title={
        horseId ? (
          <Link to={`/horses/${horseId}`} className="text-[var(--link-gold)] hover:underline">
            {line}
          </Link>
        ) : (
          line
        )
      }
      body={null}
    />
  );
};
