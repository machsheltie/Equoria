/**
 * The Head Admin's reminder that next month has no published theme (Equoria-4m2ca.2). The
 * server sends `{ monthKey }`, written 'YYYY-MM'.
 */

import React from 'react';
import { Link } from 'react-router';
import type { GameNotification } from '@/lib/api-client';
import { monthWords } from '@/components/staff/seasonalWords';
import { GameNotifShell } from './GameNotifShell';

/** The month's name alone: 'January' for '2027-01'. */
const monthName = (value: unknown): string =>
  typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
    ? monthWords(value).split(' ')[0]
    : 'Next month';

export const ThemeReminderRow: React.FC<{ notif: GameNotification }> = ({ notif }) => (
  <GameNotifShell
    notif={notif}
    iconBg="bg-[var(--role-accent-bg)]"
    emoji="🗓️"
    badgeLabel="Seasonal Events"
    badgeVariant="default"
    title={`${monthName(notif.payload?.monthKey)} has no published theme yet.`}
    body={
      <>
        <p>Choose its pieces before the 1st: they cannot be changed once the month begins.</p>
        <Link
          to="/steward"
          className="inline-flex min-h-[44px] items-center font-medium text-[var(--link-gold)] hover:underline"
        >
          Open the Steward&apos;s Office
        </Link>
      </>
    }
  />
);
