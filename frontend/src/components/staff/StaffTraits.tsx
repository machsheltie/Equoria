/**
 * StaffTraits — the Owner's three trait tools (Equoria-p7g0n, owner ruling
 * Q-DESK-509 A, 2026-12-07).
 *
 * Owner only (traits.hidden.view): every trait a horse can carry with its
 * rarity and how many times it has been revealed, and "run tonight's trait
 * pass now", the same pass the nightly job runs. Rarities and hidden traits
 * are Stacey's alone; the server refuses everyone else and the office shows
 * this area only to the account that holds the tool. A ledger, not a
 * dashboard: one sentence of totals, one table, one button. Authored words
 * only; no stored trait id or rarity code reaches the page.
 */

import React, { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { ErrorState, InlineError, SectionLoading } from '@/components/ui/state';
import {
  isCheckinRequired,
  useRunTraitPass,
  useTraitRevealTotals,
  useTraitRoster,
} from '@/hooks/api/useStaff';
import type { TraitPassRun, TraitRevealTotals, TraitRosterEntry } from '@/lib/api/staff';
import { userMessageFor } from '@/lib/http/userMessage';
import { staffErrorMessage } from './staffMessages';
import StaffSection from './StaffSection';

const rarityWords: Record<string, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  legendary: 'Legendary',
  ultraRare: 'Ultra rare',
};

const leaningWords: Record<string, string> = {
  positive: 'Positive',
  negative: 'Negative',
};

const passMessages = {
  403: 'Only the Owner can run the trait pass.',
  // It runs like the nightly job, so a hold (or a run already going) stops it.
  409: 'The nightly jobs are held, or they are running now. Release them or wait, then try again.',
};

function count(n: number, one: string, many: string): string {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

function totalsWords({ total, byCategory }: TraitRevealTotals): string {
  const retired =
    byCategory.unknown > 0
      ? `, and ${byCategory.unknown.toLocaleString()} from traits no longer on the list`
      : '';
  return (
    `${count(total, 'trait', 'traits')} revealed in all: ` +
    `${byCategory.positive.toLocaleString()} positive, ${byCategory.negative.toLocaleString()} negative${retired}.`
  );
}

function passWords(run: TraitPassRun): string {
  if (run.skipped !== null) {
    return 'Nothing was revealed: the trait reveal settings are not finished yet.';
  }
  const failed =
    run.errors > 0 ? `, ${count(run.errors, 'horse', 'horses')} could not be checked` : '';
  return `${count(run.horsesEvaluated, 'horse', 'horses')} checked, ${count(
    run.changes,
    'trait',
    'traits'
  )} revealed${failed}.`;
}

const tableName = 'Every trait a horse can carry';

function TraitTable({
  roster,
  revealed,
}: {
  roster: TraitRosterEntry[];
  revealed: Record<string, number>;
}) {
  return (
    // Scrolls sideways on a narrow screen; tabIndex lets the keyboard reach it in every browser.
    <div className="overflow-x-auto" role="region" aria-label={tableName} tabIndex={0}>
      <table className="min-w-full text-sm">
        <caption className="sr-only">{tableName}</caption>
        <thead>
          <tr className="text-left text-[var(--text-secondary)]">
            <th scope="col" className="px-3 py-2">
              Trait
            </th>
            <th scope="col" className="px-3 py-2">
              Leaning
            </th>
            <th scope="col" className="px-3 py-2">
              Rarity
            </th>
            <th scope="col" className="px-3 py-2 text-right">
              Times revealed
            </th>
          </tr>
        </thead>
        <tbody>
          {roster.map((trait) => (
            <tr key={trait.name} className="border-t border-[var(--border-muted)]">
              <th
                scope="row"
                className="px-3 py-2 text-left font-normal text-[var(--text-primary)]"
              >
                {trait.label}
              </th>
              <td className="px-3 py-2 text-role-secondary">
                {leaningWords[trait.type] ?? 'Not set'}
              </td>
              <td className="px-3 py-2 text-[var(--text-primary)]">
                {rarityWords[trait.rarity] ?? 'Not set'}
              </td>
              <td className="px-3 py-2 text-right tabular-nums text-[var(--text-primary)]">
                {(revealed[trait.name] ?? 0).toLocaleString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface StaffTraitsProps {
  onCheckinRequired: () => void;
}

export function StaffTraits({ onCheckinRequired }: StaffTraitsProps) {
  const roster = useTraitRoster();
  const totals = useTraitRevealTotals();
  const pass = useRunTraitPass();

  const checkinLapsed =
    isCheckinRequired(roster.error) ||
    isCheckinRequired(totals.error) ||
    isCheckinRequired(pass.error);
  useEffect(() => {
    if (checkinLapsed) {
      onCheckinRequired();
    }
  }, [checkinLapsed, onCheckinRequired]);

  let body: React.ReactNode;
  if (roster.isPending || totals.isPending) {
    body = <SectionLoading label="Reading the trait list" />;
  } else if (roster.isError || totals.isError) {
    const failed = roster.isError ? roster : totals;
    const { title, message, retryable } = userMessageFor(failed.error);
    body = (
      <ErrorState
        title={title}
        message={message}
        retry={retryable ? { label: 'Try Again', onClick: () => void failed.refetch() } : undefined}
      />
    );
  } else {
    body = (
      <>
        <p className="mb-3 text-sm text-[var(--text-primary)]">{totalsWords(totals.data)}</p>
        <TraitTable roster={roster.data} revealed={totals.data.byTraitName} />
      </>
    );
  }

  return (
    <StaffSection
      title="Traits"
      intro="Every trait a horse can carry, how rare it is, and how many times each has been revealed. Only you see this."
    >
      {body}
      <div className="mt-6 flex flex-col gap-2">
        <div>
          <Button
            variant="secondary"
            className="h-auto min-h-11 whitespace-normal text-balance"
            pending={pass.isPending}
            onClick={() => pass.mutate(undefined)}
          >
            Run tonight’s trait pass now
          </Button>
        </div>
        <p className="text-sm text-role-secondary">
          It rolls only days that have already ended, so a second run today reveals nothing twice.
        </p>
        {pass.isError && <InlineError message={staffErrorMessage(pass.error, passMessages)} />}
        {pass.isSuccess && (
          <p role="status" className="text-sm text-[var(--text-primary)]">
            {passWords(pass.data)}
          </p>
        )}
      </div>
    </StaffSection>
  );
}

export default StaffTraits;
