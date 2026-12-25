/**
 * Equoria-8o83w.3: a piece sold from a World shop's shelf. The server sends
 * `{ goodName, shopName, price }` to the seller, and never who bought it.
 */

import React from 'react';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifShell } from './GameNotifShell';

export const ShopSaleRow: React.FC<{ notif: GameNotification }> = ({ notif }) => {
  const { goodName, shopName, price } = notif.payload ?? {};
  const good = typeof goodName === 'string' && goodName.trim() !== '' ? goodName.trim() : 'piece';
  const where =
    typeof shopName === 'string' && shopName.trim() !== '' ? ` at the ${shopName.trim()}` : '';
  const paid =
    typeof price === 'number' && Number.isFinite(price)
      ? ` for ${price.toLocaleString('en-US')} EQ`
      : '';
  return (
    <GameNotifShell
      notif={notif}
      iconBg="bg-[var(--role-success-bg)]"
      emoji="🪡"
      badgeLabel="Sold"
      badgeVariant="success"
      title="From the players’ shelf"
      body={
        <p>
          Your {good} sold{where}
          {paid}.
        </p>
      }
    />
  );
};
