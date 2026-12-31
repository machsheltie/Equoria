/**
 * The Steward's Office (Equoria-puj1e.1, docs/features/staff-foundation.md).
 *
 * A hidden room for the game's stewards: the admin and the moderators. It is
 * reached only by its address and is not in any navigation. StewardGate
 * (components/staff/StewardGate.tsx) mounts this page only once GET /staff/me
 * has answered for a steward; for everyone else, and whenever /me stops
 * answering for one, the address renders exactly like an unknown one
 * (STAFF-CR-17).
 *
 * - /me decides everything. Untrusted browser → check in by email code.
 *   Trusted → the areas the account's capabilities allow.
 * - If any area or action is refused with staffCheckinRequired (the 30-day
 *   trust ran out mid-visit), the page returns to check-in.
 * - If any area or action gets a 404, /me is asked again at once; a steward
 *   revoked mid-visit then gets /me's 404 and the gate replaces the office
 *   with the not-found page in place.
 * - Plain and open: a title, then each area under its own heading and rule.
 *   No dashboard tiles, no cards.
 */

import React, { useCallback, useState } from 'react';
import { PageContainer } from '@/components/layout/PageContainer';
import StaffActionLog from '@/components/staff/StaffActionLog';
import StaffCheckIn from '@/components/staff/StaffCheckIn';
import StaffClubs from '@/components/staff/StaffClubs';
import StaffConduct from '@/components/staff/StaffConduct';
import StaffForumReports from '@/components/staff/StaffForumReports';
import StaffForumWords from '@/components/staff/StaffForumWords';
import StaffHeldPosts from '@/components/staff/StaffHeldPosts';
import StaffHorseAges from '@/components/staff/StaffHorseAges';
import StaffHorseLookup from '@/components/staff/StaffHorseLookup';
import StaffOutage from '@/components/staff/StaffOutage';
import { StaffFlaggedAddresses } from '@/components/staff/StaffLinkedAccounts';
import StaffPayrollDiagnostics from '@/components/staff/StaffPayrollDiagnostics';
import StaffPremium from '@/components/staff/StaffPremium';
import StaffPremiumTokens from '@/components/staff/StaffPremiumTokens';
import StaffQuarantinedShows from '@/components/staff/StaffQuarantinedShows';
import StaffRenames from '@/components/staff/StaffRenames';
import StaffSeasonal from '@/components/staff/StaffSeasonal';
import StaffServerHealth from '@/components/staff/StaffServerHealth';
import StaffRoles from '@/components/staff/StaffRoles';
import StaffTickets from '@/components/staff/StaffTickets';
import StaffTraits from '@/components/staff/StaffTraits';
import { useAuth } from '@/contexts/AuthContext';
import { useGatedStaffMe } from '@/components/staff/StewardGate';
import { isCheckinRequired, useStaffRevocationWatch } from '@/hooks/api/useStaff';
import NotFoundPage from './NotFoundPage';

export default function StewardsOfficePage() {
  const { user } = useAuth();
  const me = useGatedStaffMe();
  const [checkinLapsed, setCheckinLapsed] = useState(false);
  const onCheckinRequired = useCallback(() => setCheckinLapsed(true), []);
  useStaffRevocationWatch(onCheckinRequired);
  const onCheckedIn = useCallback(() => setCheckinLapsed(false), []);

  // The gate mounts the office only with a steward's /me in hand. A failed
  // background refetch keeps the areas (and any open dialog or half-written
  // form) on screen with the last good answer; its 404 is the gate's to act on.
  if (!me.data) {
    return <NotFoundPage />;
  }

  const { capabilities, trusted } = me.data;
  const can = (capability: string) => capabilities.includes(capability);
  const showCheckIn = !trusted || checkinLapsed || isCheckinRequired(me.error);

  return (
    // On a narrow screen every button in the Office may wrap: with large text a
    // one-line label is wider than the page. So may one long word, above all a
    // username (30 letters, no space): without this it pushes the page sideways.
    // The trait table keeps whole words and scrolls in its own box, and form labels
    // (authored words) keep theirs rather than shrink to a narrow field. Area headings
    // are sized to the screen there, so their longest word fits at double text.
    <PageContainer
      variant="content"
      className="pb-12 max-sm:[overflow-wrap:anywhere] max-sm:[&_table]:[overflow-wrap:normal] max-sm:[&_label]:[overflow-wrap:normal] max-sm:[&_button]:h-auto max-sm:[&_button]:min-h-11 max-sm:[&_button]:whitespace-normal max-sm:[&_button]:text-balance max-sm:[&_h2]:text-[length:min(var(--text-xl),11vw)]"
      data-testid="stewards-office"
    >
      <header className="mb-8">
        <h1 className="font-[family-name:var(--font-announcer)] text-[length:min(1.875rem,14vw)] font-bold leading-[1.2] text-[var(--text-primary)]">
          The Steward&apos;s Office
        </h1>
        <p className="mt-2 text-role-secondary">
          Where the game&apos;s stewards keep the ledger and answer each other&apos;s notes.
        </p>
        <div
          aria-hidden="true"
          className="mt-4 h-0.5 w-40 max-w-full"
          style={{ background: 'var(--gradient-gold-divider)' }}
        />
      </header>

      {showCheckIn ? (
        <StaffCheckIn onCheckedIn={onCheckedIn} />
      ) : (
        <div className="flex flex-col gap-10">
          {(can('ticket.file') || can('ticket.resolve')) && (
            <StaffTickets
              canFile={can('ticket.file')}
              canResolve={can('ticket.resolve')}
              onCheckinRequired={onCheckinRequired}
            />
          )}
          {can('warn') && (
            <StaffConduct
              onCheckinRequired={onCheckinRequired}
              canLift={can('conduct.lift')}
              canCoolDown={can('post.moderate')}
              canSeeLinked={can('accounts.linked.view')}
              canSeeIdentity={can('view.identity')}
            />
          )}
          {can('post.review') && <StaffHeldPosts onCheckinRequired={onCheckinRequired} />}
          {can('report.review') && <StaffForumReports onCheckinRequired={onCheckinRequired} />}
          {can('words.manage') && <StaffForumWords onCheckinRequired={onCheckinRequired} />}
          {can('clubs.create') && <StaffClubs onCheckinRequired={onCheckinRequired} />}
          {can('premium.membership') && <StaffPremium onCheckinRequired={onCheckinRequired} />}
          {can('premium.tokens') && <StaffPremiumTokens onCheckinRequired={onCheckinRequired} />}
          {can('rename') && <StaffRenames onCheckinRequired={onCheckinRequired} />}
          {can('accounts.linked.view') && (
            <StaffFlaggedAddresses onCheckinRequired={onCheckinRequired} />
          )}
          {can('roles.manage') && (
            <StaffRoles
              onCheckinRequired={onCheckinRequired}
              canAppointAdmin={can('roles.manage')}
            />
          )}
          {can('shows.quarantine.resolve') && (
            <StaffQuarantinedShows onCheckinRequired={onCheckinRequired} />
          )}
          {can('payroll.diagnose') && (
            <StaffPayrollDiagnostics onCheckinRequired={onCheckinRequired} />
          )}
          {can('server.health.view') && <StaffServerHealth onCheckinRequired={onCheckinRequired} />}
          {can('horse.admin') && <StaffHorseLookup onCheckinRequired={onCheckinRequired} />}
          {can('horses.age.set') && <StaffHorseAges onCheckinRequired={onCheckinRequired} />}
          {/* Q-DESK-509 A: the trait tools are the Owner's alone, like hidden traits. */}
          {can('traits.hidden.view') && <StaffTraits onCheckinRequired={onCheckinRequired} />}
          {can('seasonal.schedule') && <StaffSeasonal onCheckinRequired={onCheckinRequired} />}
          {can('time-back') && <StaffOutage onCheckinRequired={onCheckinRequired} />}
          {(can('log.view.own') || can('log.view.all')) && (
            <StaffActionLog
              selfId={user?.id === undefined ? undefined : String(user.id)}
              canSeeNames={can('roles.manage')}
              canFilter={can('log.view.all')}
              onCheckinRequired={onCheckinRequired}
            />
          )}
        </div>
      )}
    </PageContainer>
  );
}
