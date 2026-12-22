import Currency from '@/components/ui/Currency';

/** Nothing won is said as no prize, never as "0 EQ" (Equoria-aw2wp). */
export function NoPrize() {
  return (
    <span role="img" aria-label="no prize">
      —
    </span>
  );
}

/** What a placing was paid; an unknown amount stays Currency's "unknown amount". */
export default function PrizeAmount({ amount }: { amount: number }) {
  return amount === 0 ? <NoPrize /> : <Currency amount={amount} />;
}
