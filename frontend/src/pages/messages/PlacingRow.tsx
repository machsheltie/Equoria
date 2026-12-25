/**
 * Show placing rows (Equoria-cao7n): `competitionPlacement`, the notice of a top-three
 * finish. A show judged in classes names the age class; a ridden show, or a notice written
 * before the class was stored, is the same line without it. A theme show's top three also
 * read the pieces they brought home (Equoria-hmm14.4).
 */

import React from 'react';
import Currency from '@/components/ui/Currency';
import type { GameNotification } from '@/lib/api-client';
import { piecesLabel } from '@/lib/utils/piecesLabel';
import { GameNotifShell } from './GameNotifShell';

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

export const PlacingRow: React.FC<{ notif: GameNotification }> = ({ notif }) => {
  const p = notif.payload ?? {};
  const horseName = text(p.horseName) ?? 'Your horse';
  const placement = text(p.placement);
  const ageClass = text(p.ageClass);
  const showName = text(p.showName) ?? 'a show';
  const prize = typeof p.prizeWon === 'number' && p.prizeWon > 0 ? p.prizeWon : null;
  const materialName = text(p.materialName);
  const pieces = typeof p.materialCount === 'number' && p.materialCount > 0 ? p.materialCount : 0;
  const placed = placement ? `placed ${placement}` : 'placed';
  const among = ageClass ? ` among ${ageClass}` : '';
  return (
    <GameNotifShell
      notif={notif}
      iconBg="bg-[var(--role-success-bg)]"
      emoji="🏆"
      badgeLabel="Show Result"
      badgeVariant="success"
      title={`${horseName} ${placed}${among} in ${showName}.`}
      body={
        materialName && pieces ? (
          <p>
            You won{' '}
            {prize && (
              <>
                <Currency amount={prize} /> and{' '}
              </>
            )}
            {piecesLabel(pieces)} of {materialName}.
          </p>
        ) : prize ? (
          <p>
            Prize: <Currency amount={prize} />
          </p>
        ) : null
      }
    />
  );
};
