import React from 'react';
import type { GameNotification } from '@/lib/api-client';
import { StarMark } from '@/pages/horse-detail/stud/StarMark';
import { GameNotifShell } from './GameNotifShell';

/**
 * Equoria-q4uem.9: breeding at stud, said in plain words. A gold star for now
 * (owner ruling q110, 2026-10-27). Decline reasons are read as codes for the
 * wording only; no stored code or server message reaches the screen.
 */
const studBadges: Record<string, string> = {
  studBooked: 'Stud Booking',
  studRequestReceived: 'Breeding Request',
  studRequestApproved: 'Request Accepted',
  studRequestDeclined: 'Request Declined',
  studRequestCancelled: 'Request Withdrawn',
};

function studSentence(notif: GameNotification): string {
  const p = notif.payload ?? {};
  const text = (value: unknown, fallback: string) =>
    typeof value === 'string' && value.length > 0 ? value : fallback;
  const dam = text(p.damName, 'a mare');
  const sire = text(p.sireName, 'your stallion');
  const fee = typeof p.fee === 'number' ? p.fee.toLocaleString('en-US') : null;
  switch (notif.type) {
    case 'studBooked':
      return `${text(p.mareOwnerName, 'A player')} bred ${dam} to ${sire}.${fee ? ` You earned ${fee} EQ.` : ''}`;
    case 'studRequestReceived':
      return `${text(p.mareOwnerName, 'A player')} asks to breed ${dam} to ${sire}.`;
    case 'studRequestApproved':
      return `Accepted. ${dam} is in foal to ${sire}, due in 7 days.`;
    case 'studRequestDeclined':
      return p.declineReason === 'rejected'
        ? `The request for ${dam} to ${sire} was declined.`
        : `The request for ${dam} to ${sire} could not go ahead.`;
    default:
      return `The request for ${dam} to ${sire} was withdrawn.`;
  }
}

export const StudNotifRow: React.FC<{ notif: GameNotification }> = ({ notif }) => (
  <GameNotifShell
    notif={notif}
    iconBg="bg-[var(--role-accent-bg)]"
    emoji=""
    icon={<StarMark />}
    badgeLabel={studBadges[notif.type] ?? 'Breeding'}
    badgeVariant="default"
    title="At stud"
    body={<p>{studSentence(notif)}</p>}
  />
);
