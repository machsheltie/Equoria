/**
 * SeasonalComingUp (Equoria-y82j8; owner ruling Q-DESK-906 A)
 *
 * The short "Coming up" strip under the Seasonal Events page opening: this month's theme, the
 * next Parade nights, the month's material to win there (Equoria-hmm14.4), and when the week's
 * tasks end, each a written line. A line with nothing
 * to say is left out, and with no lines there is no strip. Dates are the server's Eastern
 * calendar dates and are written as they are, whatever zone the browser is in.
 */
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import { useSeasonalComingUp } from '@/hooks/api/useSeasonalComingUp';
import type { SeasonalComingUpView } from '@/lib/api/seasonalComingUp';
import { formatDate } from '@/lib/formatDate';
import '@/styles/seasonalEvents.css';

const day = (date: string) => formatDate(date, { month: 'long', day: 'numeric' });
const weekday = (date: string) =>
  formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' });

function themeLine({ today, themeName, themeEndsOn }: SeasonalComingUpView): string | null {
  if (!themeName || !themeEndsOn) return null;
  return themeEndsOn === today
    ? `${themeName} is in season until midnight Eastern tonight.`
    : `${themeName} is in season until ${day(themeEndsOn)}.`;
}

function paradeLine({ today, showDays }: SeasonalComingUpView): string | null {
  const later = showDays.filter((date) => date !== today).map(day);
  const next =
    later.length > 1
      ? `The next Parade nights are ${later.join(' and ')}.`
      : later.length === 1
        ? `The next Parade night is ${later[0]}.`
        : null;
  if (!showDays.includes(today)) return next;
  return next ? `A Parade night is today. ${next}` : 'A Parade night is today.';
}

function materialLine({ today, materialName }: SeasonalComingUpView): string | null {
  if (!materialName) return null;
  const month = formatDate(today, { month: 'long' });
  return `${month}’s material is ${materialName}. Place in a theme Parade to bring some home.`;
}

function weekLine({ today, weekEndsOn }: SeasonalComingUpView): string | null {
  if (!weekEndsOn) return null;
  return weekEndsOn === today
    ? 'This week’s tasks end at midnight Eastern tonight.'
    : `This week’s tasks end ${weekday(weekEndsOn)}, at midnight Eastern.`;
}

export function SeasonalComingUp() {
  const { data, isError, isFetching, refetch } = useSeasonalComingUp();

  if (!data) {
    // While it is being read the page's own loading state speaks; only a failure is said here.
    return isError ? (
      <div className="weekly-board__aside" data-testid="seasonal-coming-up-error">
        <InlineError message="What is coming up could not be read." />
        <Button
          type="button"
          variant="outline"
          size="sm"
          pending={isFetching}
          onClick={() => void refetch()}
        >
          Try Again
        </Button>
      </div>
    ) : null;
  }

  const lines = [themeLine(data), paradeLine(data), materialLine(data), weekLine(data)].filter(
    (line): line is string => line !== null
  );
  if (lines.length === 0) return null;

  return (
    <section
      className="weekly-board__coming"
      aria-labelledby="seasonal-coming-up-heading"
      data-testid="seasonal-coming-up"
    >
      <h2 id="seasonal-coming-up-heading" className="weekly-board__coming-heading">
        Coming up
      </h2>
      <ul className="weekly-board__coming-lines">
        {lines.map((line) => (
          <li key={line} className="weekly-board__coming-line">
            {line}
          </li>
        ))}
      </ul>
    </section>
  );
}
