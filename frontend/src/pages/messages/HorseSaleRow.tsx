/**
 * Equoria-i50x1: a horse changed hands. The server sends `{ horseName, salePrice }` to the
 * seller, and those plus `sellerUsername` to the buyer ('Unknown' when it has no name).
 */

import React from 'react';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifShell } from './GameNotifShell';

export const HorseSaleRow: React.FC<{ notif: GameNotification }> = ({ notif }) => {
  const p = notif.payload ?? {};
  const sold = notif.type === 'horseSold';
  const horseName =
    typeof p.horseName === 'string' && p.horseName.trim() !== '' ? p.horseName.trim() : null;
  const price =
    typeof p.salePrice === 'number' && Number.isFinite(p.salePrice)
      ? ` for ${p.salePrice.toLocaleString('en-US')} EQ`
      : '';
  const seller =
    typeof p.sellerUsername === 'string' && p.sellerUsername !== 'Unknown'
      ? p.sellerUsername.trim()
      : '';

  let sentence: string;
  if (sold) sentence = `Sold${price}.`;
  else if (seller || price) sentence = `Bought${seller ? ` from ${seller}` : ''}${price}.`;
  else sentence = 'Now in your stable.';

  return (
    <GameNotifShell
      notif={notif}
      iconBg="bg-[var(--role-success-bg)]"
      emoji="🐴"
      badgeLabel={sold ? 'Horse Sold' : 'Horse Bought'}
      badgeVariant="success"
      title={horseName ?? (sold ? 'Your horse' : 'A horse')}
      body={<p>{sentence}</p>}
    />
  );
};
