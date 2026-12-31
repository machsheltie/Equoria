/**
 * StaffPremium: the Owner gives a player Premium, adds months, changes the level and ends it
 * (Equoria-hoawb.3, owner rulings Q-DESK-1044, 1045, 622).
 *
 * No confirm page and no receipt: each button names what it does, and the sentence above it changes.
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormField, Input, Select } from '@/components/ui/form';
import { ErrorState, InlineError, SectionLoading } from '@/components/ui/state';
import { useLookupUser } from '@/hooks/api/useStaff';
import { useChangePremium, usePlayerPremium, usePremiumMembers } from '@/hooks/api/useStaffPremium';
import type { PremiumChange, PremiumMember, SeenPremium } from '@/lib/api/staffPremium';
import { userMessageFor } from '@/lib/http/userMessage';
import { useCheckinWatch, wraps } from './premiumOfficeParts';
import {
  changedMeanwhile,
  levelNames,
  levelWords,
  memberWords,
  monthWords,
  onlyPlayers,
  premiumError,
  premiumRefusal,
  premiumSentence,
  tooManyMonths,
} from './premiumWords';
import RefreshFailedNotice from './RefreshFailedNotice';
import { staffErrorMessage } from './staffMessages';
import StaffSection from './StaffSection';
import '@/styles/staffPremium.css';

/** Past the last year the server keeps, which has the exact limit; more is not worth sending. */
const mostMonths = 96_000;

const levels = Object.keys(levelNames).map(Number);

const lookupMessages = {
  400: 'Enter a username.',
  404: 'No player goes by that name.',
};

interface WatchProps {
  onCheckinRequired: () => void;
}

interface ControlProps {
  /** Send one change. `onDone` runs once it went through. */
  send: (change: PremiumChange, onDone?: () => void) => void;
  /** The change that waits for its answer. Every button is off meanwhile. */
  waiting: PremiumChange | undefined;
  /** The membership the page shows, as one value that differs whenever any of it does. */
  shown: string;
}

function MonthsForm({
  label,
  action,
  waiting,
  shown,
  words,
  onSubmit,
}: {
  label: string;
  action: PremiumChange['action'];
  waiting: ControlProps['waiting'];
  shown: ControlProps['shown'];
  /** The button's words, with the months typed or without any. */
  words: (months: string | null) => string;
  onSubmit: (months: number, onDone: () => void) => void;
}) {
  const [typed, setTyped] = useState('');
  const [sent, setSent] = useState<{ months: number; shown: string } | null>(null);
  const months = /^\d+$/.test(typed.trim()) ? Number(typed) : 0;
  // The membership changed after the amount was sent, so it may be in it already (the answer can
  // be lost): the box does not offer it a second time. By number: "03" and "3" are one amount.
  if (sent && sent.shown !== shown) {
    setSent(null);
    if (months === sent.months) setTyped('');
  }
  const tooMany = months > mostMonths;
  const ready = months > 0 && !tooMany;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || waiting) return;
    setSent({ months, shown });
    onSubmit(months, () => setTyped(''));
  };

  return (
    <form onSubmit={submit} className="staff-premium__stack" noValidate>
      <div className="staff-premium__line">
        <FormField label={label} className="staff-premium__amount">
          {(field) => (
            <Input
              {...field}
              inputMode="numeric"
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          )}
        </FormField>
        <Button
          type="submit"
          variant="secondary"
          className={wraps}
          pending={waiting?.action === action}
          disabled={!ready || waiting !== undefined}
        >
          {words(ready ? monthWords(months) : null)}
        </Button>
      </div>
      {tooMany && <InlineError message={tooManyMonths} />}
    </form>
  );
}

function GiveForm({ send, waiting, shown }: ControlProps) {
  const [level, setLevel] = useState(levels[0]);
  const { data } = usePremiumMembers();
  const what = data?.levels.find((one) => one.level === level);
  const whatId = useId();

  return (
    <div className="staff-premium__stack staff-premium__stack--steps">
      <div>
        <FormField label="Level" className="staff-premium__amount">
          {(field) => (
            <Select
              {...field}
              aria-describedby={whatId}
              value={level}
              onChange={(event) => setLevel(Number(event.target.value))}
              options={levels.map((one) => ({ value: String(one), label: levelNames[one] }))}
            />
          )}
        </FormField>
        <p id={whatId} className="staff-premium__note">
          {what && levelWords(what)}
        </p>
      </div>
      <MonthsForm
        label="Months"
        action="give"
        waiting={waiting}
        shown={shown}
        words={(months) => (months ? `Give ${months} of ${levelNames[level]}` : 'Give Premium')}
        onSubmit={(months, onDone) => send({ action: 'give', level, months }, onDone)}
      />
    </div>
  );
}

function EndButton({ send, waiting }: ControlProps) {
  return (
    <div>
      <Button
        variant="secondary"
        className={wraps}
        pending={waiting?.action === 'end'}
        disabled={waiting !== undefined}
        onClick={() => send({ action: 'end' })}
      >
        End Premium now
      </Button>
    </div>
  );
}

function RunningControls({ level, send, waiting, shown }: ControlProps & { level: number }) {
  return (
    <>
      <MonthsForm
        label="Months to add"
        action="add-months"
        waiting={waiting}
        shown={shown}
        words={(months) => (months ? `Add ${months}` : 'Add months')}
        onSubmit={(months, onDone) => send({ action: 'add-months', months }, onDone)}
      />
      <div className="staff-premium__line">
        {levels
          .filter((one) => one !== level)
          .map((one) => (
            <Button
              key={one}
              variant="secondary"
              className={wraps}
              pending={waiting?.action === 'level' && waiting.level === one}
              disabled={waiting !== undefined}
              onClick={() => send({ action: 'level', level: one })}
            >
              Change to {levelNames[one]}
            </Button>
          ))}
      </div>
      <EndButton send={send} waiting={waiting} shown={shown} />
    </>
  );
}

function FoundPlayer({ userId, onCheckinRequired }: WatchProps & { userId: string }) {
  const player = usePlayerPremium(userId);
  const change = useChangePremium(userId);
  useCheckinWatch([player.error, change.error], onCheckinRequired);

  if (player.isPending) {
    return <SectionLoading label="Loading the player's Premium" />;
  }
  if (!player.data) {
    const { title, retryable } = userMessageFor(player.error);
    return (
      <ErrorState
        title={title}
        message={premiumError(player.error)}
        retry={retryable ? { label: 'Try Again', onClick: () => void player.refetch() } : undefined}
      />
    );
  }

  const { isPlayer, membership } = player.data;
  const running = membership?.active === true;
  const seen: SeenPremium | null = membership && {
    level: membership.level,
    startsAt: membership.startsAt,
    endsAt: membership.endsAt,
    lastChangeId: membership.lastChangeId,
  };
  const controls: ControlProps = {
    waiting: change.isPending ? change.variables.change : undefined,
    shown: JSON.stringify(seen),
    send: (what, onDone) => {
      if (!change.isPending) change.mutate({ change: what, seen }, { onSuccess: onDone });
    },
  };

  let problem: string | undefined;
  if (change.isError) {
    // After a lost answer, "try again" would do it twice if the change was in fact made.
    const wentThrough =
      (change.variables.seen?.lastChangeId ?? null) !== (seen?.lastChangeId ?? null);
    problem =
      premiumRefusal(change.error) ??
      (wentThrough ? changedMeanwhile : staffErrorMessage(change.error));
  }

  return (
    <div className="staff-premium__stack staff-premium__stack--roomy">
      {player.isRefetchError && (
        <RefreshFailedNotice
          what="the player's Premium"
          error={player.error}
          onRetry={() => void player.refetch()}
          pending={player.isRefetching}
        />
      )}
      <div>
        <p role="status" className="staff-premium__words">
          {premiumSentence(player.data)}
        </p>
        {!isPlayer && <p className="staff-premium__note">{onlyPlayers}</p>}
        {problem && <InlineError message={problem} />}
      </div>
      {isPlayer && !running && <GiveForm {...controls} />}
      {isPlayer && running && <RunningControls level={membership.level} {...controls} />}
      {!isPlayer && running && <EndButton {...controls} />}
    </div>
  );
}

function MemberRow({ member, onLookUp }: { member: PremiumMember; onLookUp: () => void }) {
  const wordsId = useId();
  return (
    <li className="staff-premium__gift">
      <div className="staff-premium__line">
        <span id={wordsId} className="staff-premium__words staff-premium__words--beside">
          {memberWords(member)}
        </span>
        <Button variant="secondary" aria-describedby={wordsId} onClick={onLookUp}>
          Look up
        </Button>
      </div>
    </li>
  );
}

function Everyone({
  onLookUp,
  onCheckinRequired,
}: WatchProps & { onLookUp: (member: PremiumMember) => void }) {
  const headingId = useId();
  const list = usePremiumMembers();
  useCheckinWatch([list.error], onCheckinRequired);

  let body: React.ReactNode;
  if (list.isPending) {
    body = <SectionLoading label="Loading everyone with Premium" />;
  } else if (!list.data) {
    const { title, message, retryable } = userMessageFor(list.error);
    body = (
      <ErrorState
        title={title}
        message={message}
        retry={retryable ? { label: 'Try Again', onClick: () => void list.refetch() } : undefined}
      />
    );
  } else if (list.data.members.length === 0) {
    body = <p className="staff-premium__note">No one has Premium.</p>;
  } else {
    body = (
      <ul className="staff-premium__gifts">
        {list.data.members.map((member) => (
          <MemberRow key={member.userId} member={member} onLookUp={() => onLookUp(member)} />
        ))}
      </ul>
    );
  }

  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="staff-premium__heading">
        Everyone with Premium
      </h3>
      {list.isRefetchError && (
        <RefreshFailedNotice
          what="the list"
          error={list.error}
          onRetry={() => void list.refetch()}
          pending={list.isRefetching}
        />
      )}
      {body}
    </section>
  );
}

export function StaffPremium({ onCheckinRequired }: WatchProps) {
  const lookup = useLookupUser();
  const [username, setUsername] = useState('');
  /** Opened from the list. `press` makes a second press read the same player again. */
  const [opened, setOpened] = useState<{ userId: string; press: number } | null>(null);
  const openedRef = useRef<HTMLDivElement>(null);
  useCheckinWatch([lookup.error], onCheckinRequired);

  useEffect(() => {
    if (opened) openedRef.current?.focus();
  }, [opened]);

  const find = (event: React.FormEvent) => {
    event.preventDefault();
    if (username.trim() === '') return;
    setOpened(null);
    lookup.mutate(username.trim());
  };
  const lookUp = (member: PremiumMember) => {
    lookup.reset();
    setUsername(member.username);
    setOpened((last) => ({ userId: member.userId, press: (last?.press ?? 0) + 1 }));
  };
  const userId = opened?.userId ?? lookup.data?.id;

  return (
    <StaffSection title="Premium" intro="Only you can give Premium.">
      <div className="staff-premium__stack staff-premium__stack--roomy">
        <form onSubmit={find} className="staff-premium__stack" noValidate>
          <div className="staff-premium__line">
            <FormField label="Player's username" className="staff-premium__name">
              {(field) => (
                <Input
                  {...field}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="off"
                />
              )}
            </FormField>
            <Button
              type="submit"
              variant="secondary"
              pending={lookup.isPending}
              disabled={username.trim() === ''}
            >
              Find
            </Button>
          </div>
          {lookup.isError && (
            <InlineError message={staffErrorMessage(lookup.error, lookupMessages)} />
          )}
        </form>
        {userId && (
          <div ref={openedRef} tabIndex={-1} role="group" aria-label="The player's Premium">
            <FoundPlayer
              key={`${userId}:${opened?.press ?? 0}`}
              userId={userId}
              onCheckinRequired={onCheckinRequired}
            />
          </div>
        )}
        <Everyone onLookUp={lookUp} onCheckinRequired={onCheckinRequired} />
      </div>
    </StaffSection>
  );
}

export default StaffPremium;
