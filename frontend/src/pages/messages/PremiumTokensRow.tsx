/**
 * Premium Tokens the player was given (Equoria-hoawb.2). The server sends `{ tokens, from }`, and
 * for a show win also `{ horseName, showName }`. `from` is a code: it picks the sentence and is
 * never shown.
 */

import React from 'react';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifShell } from './GameNotifShell';

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

function sentence(p: Record<string, unknown>): string {
  const { tokens } = p;
  if (typeof tokens !== 'number' || !Number.isInteger(tokens) || tokens < 1) {
    return 'You have new Premium Tokens.';
  }
  const word = tokens === 1 ? 'Token' : 'Tokens';
  if (p.from === 'membership') {
    return `Your Premium ${word} ${tokens === 1 ? 'is' : 'are'} here: ${tokens}.`;
  }
  if (p.from === 'gift') {
    return `The Head Admin sent you ${tokens} Premium ${word}.`;
  }
  const horseName = text(p.horseName);
  const showName = text(p.showName);
  if (p.from === 'showWin' && horseName && showName) {
    // A theme can be called "The ...", and its shows with it.
    const show = showName.replace(/^the\s+/i, '');
    return `${horseName} won the ${show}. You have won ${tokens} Premium ${word}.`;
  }
  return `You have ${tokens} new Premium ${word}.`;
}

export const PremiumTokensRow: React.FC<{ notif: GameNotification }> = ({ notif }) => (
  <GameNotifShell
    notif={notif}
    iconBg="bg-[var(--role-success-bg)]"
    emoji="✨"
    badgeLabel="Premium"
    badgeVariant="success"
    title="Premium Tokens"
    body={<p>{sentence(notif.payload ?? {})}</p>}
  />
);
