/**
 * The piece first place wins at a theme show (Equoria-4m2ca.7). The server sends
 * `{ showName, horseName, itemName }`; a horse that is gone by then has no name.
 */

import React from 'react';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifShell } from './GameNotifShell';

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

export const ThemePrizeRow: React.FC<{ notif: GameNotification }> = ({ notif }) => {
  const p = notif.payload ?? {};
  const horseName = text(p.horseName) ?? 'Your horse';
  const showName = text(p.showName);
  const itemName = text(p.itemName);
  // A theme can be called "The ...", and its shows with it.
  const show = showName ? `the ${showName.replace(/^the\s+/i, '')}` : 'a theme show';
  return (
    <GameNotifShell
      notif={notif}
      iconBg="bg-[var(--role-success-bg)]"
      emoji="🏆"
      badgeLabel="Show Prize"
      badgeVariant="success"
      title={`${horseName} won ${show}.`}
      body={<p>{itemName ? `The ${itemName}` : 'Your prize'} is in your inventory.</p>}
    />
  );
};
