import { useRef } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import BusyStatus from '@/components/common/BusyStatus';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import type { StaffPayLine } from '@/lib/api/staffPay';
import { actionMessageFor, priceChangedCopy } from '@/lib/http/actionMessage';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import { coins } from './coins';

const payRefusalCopy = {
  insufficientFunds: "Your balance doesn't cover this pay.",
  alreadyPaid: 'Already paid for this week.',
  ...priceChangedCopy,
};

/**
 * One groom's or rider's weekly pay: the fee on the button, one click, no receipt.
 * Disabled once this week is paid or while the balance is short; the fee still shows.
 * After a refused press only the new amount is known, so the older figures go until the re-read.
 */
export default function PayAction({
  label,
  line,
  onPay,
  pending,
  reading,
  error,
  testId,
  unpaidLabel,
}: {
  label: string;
  line: StaffPayLine;
  /** The answer to the press; nothing when this one is already on its way. */
  onPay: () => Promise<unknown> | undefined;
  pending: boolean;
  /** The pay is being read again. */
  reading: boolean;
  error: unknown;
  testId: string;
  unpaidLabel: string;
}) {
  // A keyboard on the button rests on the line under it once there is nothing to press. After a
  // refusal the pay is read again, and that can say as much (Equoria-r4j5y).
  const rest = useRef<HTMLParagraphElement>(null);
  const focus = useReturnFocus(pending || (Boolean(error) && reading), rest);
  return (
    <>
      {!line.amountOnly && (
        <p className="text-[var(--text-secondary)]">{coins(line.weeklyFee)} EQ a week</p>
      )}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="mt-1"
        onClick={(event) => {
          const answer = onPay();
          if (!answer) return;
          focus.pressed(event.currentTarget);
          // A refusal is said below, from the mutation.
          void answer.then(focus.settled, focus.settled);
        }}
        onKeyDown={ignoreHeldEnter}
        disabled={line.paidThisWeek || !line.canAfford}
        pending={pending}
        data-testid={testId}
      >
        {label} · {coins(line.amountDue)}
        {'\u00a0'}EQ
      </Button>
      {line.paidThisWeek ? (
        <p
          ref={rest}
          tabIndex={-1}
          className="staff-row__rest mt-1 flex items-center gap-1.5 text-[var(--status-success)] sm:justify-end"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          Paid this week
        </p>
      ) : line.feeUnpaid ? (
        <p
          ref={rest}
          tabIndex={-1}
          className="staff-row__rest mt-1 flex items-center gap-1.5 font-semibold text-[var(--status-warning)] sm:justify-end"
        >
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          {unpaidLabel}
        </p>
      ) : !line.canAfford ? (
        <p ref={rest} tabIndex={-1} className="staff-row__rest mt-1 text-[var(--text-secondary)]">
          Not enough EQ
        </p>
      ) : null}
      {line.owedDue > 0 && !line.amountOnly && (
        <p className="text-xs text-[var(--text-secondary)]">
          Includes {coins(line.owedDue)} EQ owed from earlier weeks
        </p>
      )}
      {error ? (
        <div className="mt-1">
          <InlineError message={actionMessageFor(error, {}, payRefusalCopy)} />
        </div>
      ) : null}
      <BusyStatus busy={pending} words="Sending the pay…" />
    </>
  );
}
