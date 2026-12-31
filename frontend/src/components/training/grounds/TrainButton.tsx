/** "Train 400 EQ": one press, one session, the fee on the button (Equoria-dcpyc.11). */

import type { MouseEvent } from 'react';
import Currency from '@/components/ui/Currency';

export interface TrainPress {
  fee: number;
  disabled: boolean;
  /** The horse is being read again: no press counts, and the button keeps keyboard focus. */
  waiting: boolean;
  busy: boolean;
  onPress: (_discipline: string, _click: MouseEvent) => void;
  /** The discipline whose button the first-visit tour rings. */
  tourDiscipline?: string;
}

interface TrainButtonProps extends TrainPress {
  horseName: string;
  discipline: string;
}

export function TrainButton({
  horseName,
  discipline,
  fee,
  disabled,
  waiting,
  busy,
  onPress,
  tourDiscipline,
}: TrainButtonProps) {
  const price = fee > 0 ? ` for ${fee.toLocaleString('en-US')} EQ` : '';
  return (
    <button
      type="button"
      className="tg-train"
      aria-label={`Train ${horseName} in ${discipline}${price}`}
      disabled={disabled}
      aria-disabled={waiting || undefined}
      aria-busy={busy || undefined}
      data-onboarding-target={discipline === tourDiscipline ? 'training-start-button' : undefined}
      onClick={(event) => onPress(discipline, event)}
    >
      <span>Train</span>
      {fee > 0 && <Currency amount={fee} />}
    </button>
  );
}
