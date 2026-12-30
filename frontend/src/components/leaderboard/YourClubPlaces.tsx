/**
 * The viewer's own clubs, one plain line each under the winners of the club board
 * (Equoria-1dhvv; under the stand since Equoria-yaagy.5): the place on the whole board, however far down, and the wins.
 * A player in no club gets nothing.
 */
import type { YourClubStanding } from '@/lib/api/leaderboards';
import type { TimePeriod } from '@/types/leaderboard';
import './standings.css';
import './yourClubs.css';

/** A player in many clubs sees the first five. */
const linesShown = 5;

function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) {
    return `${n}th`;
  }
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}

function lineOf({ clubName, rank, wins }: YourClubStanding, period: TimePeriod): string {
  if (rank === null) {
    return `${clubName}: no wins ${period === 'monthly' ? 'this month' : 'yet'}`;
  }
  return `${clubName}: ${ordinal(rank)}, ${wins} ${wins === 1 ? 'win' : 'wins'}`;
}

export default function YourClubPlaces({
  clubs,
  period,
}: {
  clubs: YourClubStanding[];
  period: TimePeriod;
}) {
  if (clubs.length === 0) {
    return null;
  }
  return (
    <div className="your-clubs" data-testid="your-clubs">
      <h2 className="your-clubs__heading" id="your-clubs-heading">
        Your clubs
      </h2>
      <ul className="your-club-places" aria-labelledby="your-clubs-heading">
        {clubs.slice(0, linesShown).map((club) => (
          <li key={club.clubId}>{lineOf(club, period)}</li>
        ))}
      </ul>
    </div>
  );
}
