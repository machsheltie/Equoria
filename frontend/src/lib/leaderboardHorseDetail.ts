/**
 * What the horse window on the Leaderboards shows: the horse's real profile together with her
 * row on the board. Nothing is made up; what neither source knows stays unknown (Equoria-8nfc).
 */
import type { HorseDetailData } from '@/components/leaderboard/LeaderboardHorseDetailModal';
import type { LeaderboardHorseProfile } from '@/lib/api/leaderboards';
import type { LeaderboardEntryData } from '@/types/leaderboard';

// The server sends a free string. Known values pass through; anything else is unknown
// (null, shown as "—"), never a plausible real value such as 'Stallion' (Equoria-b9yi1).
const validSexes: ReadonlyArray<HorseDetailData['sex']> = ['Stallion', 'Mare', 'Colt', 'Filly'];

function coerceSex(sex: string | undefined): HorseDetailData['sex'] {
  return (validSexes as readonly string[]).includes(sex ?? '')
    ? (sex as HorseDetailData['sex'])
    : null;
}

export function buildHorseDetail(
  profile: LeaderboardHorseProfile,
  entry: LeaderboardEntryData
): HorseDetailData {
  return {
    horseId: profile.horseId,
    horseName: profile.name,
    breed: profile.breed ?? 'not recorded',
    age: profile.age,
    sex: coerceSex(profile.sex),
    level: entry.secondaryStats?.level,
    stats: { ...profile.stats },
    competitionHistory: {
      // Unknown stays unknown (shown as "—"), never the win count; a real 0 survives `??`
      // (Equoria-alnmo).
      total: entry.secondaryStats?.totalCompetitions ?? null,
      wins: entry.secondaryStats?.wins ?? profile.competitionWins,
      top3Finishes: profile.topThreeFinishes,
      // Unknown stays unknown (shown as "—"); a real 0 survives `??` (Equoria-k7plw).
      winRate: entry.secondaryStats?.winRate ?? null,
      totalPrizeMoney: entry.secondaryStats?.totalPrizeMoney ?? profile.totalEarnings,
      recentCompetitions: [],
    },
    owner: {
      ownerId: entry.ownerId,
      ownerName: entry.ownerName,
      // stableSize is omitted: neither the row nor the profile carries it.
    },
    achievements: [],
  };
}
