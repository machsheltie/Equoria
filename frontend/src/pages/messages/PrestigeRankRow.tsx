/**
 * A horse of the player's reached a new Prestige rank (Equoria-bh5ex, Q-DESK-1158 A). The server
 * sends stored codes, `{ horseId, horseName, showType, discipline, rank }`, both of the middle two
 * null for the overall rank. A rank or kind of competition not known here is never printed.
 */

import React from 'react';
import { Link } from 'react-router';
import type { GameNotification } from '@/lib/api-client';
import { prestigeRankName, prestigeTypeLabel } from '@/lib/utils/prestigeWords';
import { disciplineLabel } from '@/lib/utils/training-utils';
import { GameNotifShell } from './GameNotifShell';

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

/** "overall" or "in Dressage"; null when the page does not know the kind of competition. */
function whereReached({ showType, discipline }: Record<string, unknown>): string | null {
  if (showType === null && discipline === null) return 'overall';
  if (typeof showType !== 'string' || typeof discipline !== 'string') return null;
  const label = prestigeTypeLabel({ showType, discipline });
  return label === disciplineLabel(null) ? null : `in ${label}`;
}

export const PrestigeRankRow: React.FC<{ notif: GameNotification }> = ({ notif }) => {
  const p = notif.payload ?? {};
  const horseName = text(p.horseName) ?? 'Your horse';
  const horseId =
    typeof p.horseId === 'number' && Number.isInteger(p.horseId) && p.horseId > 0
      ? p.horseId
      : null;
  const rank = prestigeRankName(text(p.rank) ?? undefined);
  const where = whereReached(p);
  const line =
    rank && where
      ? `${horseName} has reached the Prestige rank ${rank} ${where}.`
      : `${horseName} has reached a new Prestige rank.`;
  return (
    <GameNotifShell
      notif={notif}
      iconBg="bg-[var(--role-accent-bg)]"
      emoji="🎖️"
      badgeLabel="Prestige"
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
