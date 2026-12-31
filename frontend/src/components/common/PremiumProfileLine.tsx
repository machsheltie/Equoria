/**
 * PremiumProfileLine (Equoria-hoawb.3): one sentence on the member's own Profile, with the level,
 * the day Premium ends and the day the next tokens arrive. Nothing for a player without Premium.
 */

import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import { useOwnPremium } from '@/hooks/api/usePremium';
import { formatDate } from '@/lib/formatDate';
import '@/styles/premiumProfile.css';

const dayWords = (instant: string) =>
  formatDate(instant, { year: 'numeric', month: 'long', day: 'numeric' });

export function PremiumProfileLine() {
  const { data, isError, isFetching, refetch } = useOwnPremium();

  // A failed read is said also over an earlier "no Premium", which may no longer be true.
  if (!data?.premium) {
    if (!isError) return null;
    return (
      <div className="premium-profile__trouble">
        <InlineError message="Part of your profile could not be loaded." />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          pending={isFetching}
        >
          Try again
        </Button>
      </div>
    );
  }

  const { levelName, endsAt, nextTokens } = data.premium;
  return (
    <p className="premium-profile">
      {levelName} Premium, until {dayWords(endsAt)}.
      {nextTokens &&
        ` Your next ${nextTokens.tokens} Premium Tokens arrive on ${dayWords(nextTokens.day)}.`}
    </p>
  );
}

export default PremiumProfileLine;
