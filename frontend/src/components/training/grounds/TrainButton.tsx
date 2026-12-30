/** "Train 400 EQ": one press, one session, the fee on the button (Equoria-dcpyc.11). */

import Currency from '@/components/ui/Currency';

export interface TrainPress {
  fee: number;
  disabled: boolean;
  busy: boolean;
  onPress: (_discipline: string) => void;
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
  busy,
  onPress,
}: TrainButtonProps) {
  const price = fee > 0 ? ` for ${fee.toLocaleString('en-US')} EQ` : '';
  return (
    <button
      type="button"
      className="tg-train"
      aria-label={`Train ${horseName} in ${discipline}${price}`}
      disabled={disabled}
      aria-busy={busy || undefined}
      onClick={() => onPress(discipline)}
    >
      <span>Train</span>
      {fee > 0 && <Currency amount={fee} />}
    </button>
  );
}
