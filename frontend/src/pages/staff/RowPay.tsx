/**
 * One row's pay press. Each row has its own mutation, so a refusal answered after another row was
 * pressed is still said on its own row (Equoria-6m9ia): a mutation observer follows its latest
 * press only. Who is being paid is still read from the shared mutation cache, by the page.
 */

import { usePayGroom, usePayRider } from '@/hooks/api/useStaffPay';
import type { StaffPayLine } from '@/lib/api/staffPay';
import PayAction from './PayAction';

interface RowPayProps {
  id: number;
  line: StaffPayLine;
  beingPaid: { looksBusy: (id: number) => boolean; isBusy: (id: number) => boolean };
  /** The pay is being read again. */
  reading: boolean;
}

export function GroomRowPay({ id, line, beingPaid, reading }: RowPayProps) {
  const pay = usePayGroom();
  return (
    <PayAction
      label="Pay Groom"
      line={line}
      onPay={() => {
        if (beingPaid.isBusy(id)) return undefined;
        return pay.mutateAsync({ groomId: id, price: line.amountDue });
      }}
      pending={beingPaid.looksBusy(id)}
      reading={reading}
      error={pay.error}
      testId={`pay-groom-${id}`}
      unpaidLabel="Not paid — not working until paid"
    />
  );
}

export function RiderRowPay({ id, line, beingPaid, reading }: RowPayProps) {
  const pay = usePayRider();
  return (
    <PayAction
      label="Pay Rider"
      line={line}
      onPay={() => {
        if (beingPaid.isBusy(id)) return undefined;
        return pay.mutateAsync({ riderId: id, price: line.amountDue });
      }}
      pending={beingPaid.looksBusy(id)}
      reading={reading}
      error={pay.error}
      testId={`pay-rider-${id}`}
      unpaidLabel="Not paid — not riding until paid"
    />
  );
}
