/**
 * Leaderboards (Equoria-yaagy.5; Stacey's approved pictures, Q-DESK-1249): the hanging signs, the
 * first three on the show platform, the champions' board beside them, and under the platform what
 * is the player's own. The address holds every choice, so Back, Forward and links work.
 */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { PageContainer } from '@/components/layout/PageContainer';
import BoardSigns from '@/components/leaderboard/BoardSigns';
import ChampionsBoard from '@/components/leaderboard/ChampionsBoard';
import LeaderboardHorseDetailModal from '@/components/leaderboard/LeaderboardHorseDetailModal';
import OwnHorses, { ownHorsesPerTurn } from '@/components/leaderboard/OwnHorses';
import RosetteRail from '@/components/leaderboard/RosetteRail';
import { PlatformFront } from '@/components/leaderboard/StandPlatform';
import WinnersStand from '@/components/leaderboard/WinnersStand';
import YourClubPlaces from '@/components/leaderboard/YourClubPlaces';
import '@/components/leaderboard/leaderboardsPage.css';
import { useAuth } from '@/contexts/AuthContext';
import { usePlayerCrests } from '@/hooks/api/useCrestBadges';
import { useIsBoardOutdated, useLeaderboard } from '@/hooks/api/useLeaderboard';
import { useLeaderboardHorseProfile } from '@/hooks/api/useLeaderboardHorseProfile';
import { useOwnHorseStandings } from '@/hooks/api/useOwnHorseStandings';
import { useUserRankSummary } from '@/hooks/api/useUserRankSummary';
import { useLeaderboardAddress } from '@/hooks/useLeaderboardAddress';
import type { LeaderboardResponse } from '@/lib/api/leaderboards';
import { userMessageFor } from '@/lib/http/userMessage';
import { buildHorseDetail } from '@/lib/leaderboardHorseDetail';
import { firstTurnFrom, placesPerTurn, turnHolding } from '@/lib/leaderboardTurns';
import { rankedKind } from '@/lib/leaderboardWords';
import { DISCIPLINES, formatDisciplineName } from '@/lib/utils/training-utils';
import type { BoardMark, LeaderboardEntryData, OwnHorseStanding } from '@/types/leaderboard';

const LeaderboardsPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { category, period, discipline, scope, from, change, openCategory, turnTo } =
    useLeaderboardAddress();
  const kind = rankedKind(category);
  const amongFriends = scope === 'friends';

  // Until a player picks a discipline the first is shown, so that board must load
  // (Equoria-pthuj). The address holds ids; the server ranks by the discipline's name.
  const disciplineId = category === 'discipline' ? (discipline ?? DISCIPLINES[0]?.id) : discipline;
  const disciplineName = disciplineId ? formatDisciplineName(disciplineId) : undefined;
  const board = [category, period, scope, disciplineId].join('|');

  const asked = {
    category,
    period,
    scope,
    discipline: disciplineName,
    from,
    take: placesPerTurn,
  };
  const { data: reply, isFetching, isError, refetch } = useLeaderboard(asked);
  const isOutdated = useIsBoardOutdated(asked);

  // The board no longer reaches the place asked for: friends left, or an old link.
  const total = reply?.totalEntries ?? 0;
  const lastTurn = turnHolding(total, total);
  const lastFrom = lastTurn.on === 'board' ? lastTurn.from : firstTurnFrom;
  const isPastTheEnd = reply !== undefined && from > firstTurnFrom && from > total;
  // A kept answer may be old while it is read again, or when that failed: the jump waits.
  const isOldAnswer = isFetching || isError;
  useEffect(() => {
    if (isPastTheEnd && !isOldAnswer) turnTo(lastFrom, { replace: true });
  }, [isPastTheEnd, isOldAnswer, lastFrom, turnTo]);
  const hasNoFriends = amongFriends && reply?.friendCount === 0;
  // The invitation goes only when a friend may have been made, or when reading again failed.
  const isOldInvitation = hasNoFriends && (isOutdated || isError);
  const data = isPastTheEnd || isOldInvitation ? undefined : reply;

  // The champions and the player's clubs stay while the board turns.
  const [seen, setSeen] = useState<{ board: string; reply: LeaderboardResponse }>();
  if (data && (seen?.reply !== data || seen.board !== board)) setSeen({ board, reply: data });
  const known = data ?? (seen?.board === board ? seen.reply : undefined);
  const champions = (!hasNoFriends && known?.champions) || [];

  /** The own horse last pressed. She is marked only on the turn she was looked for on. */
  const turn = `${board}|${from}`;
  const [found, setFound] = useState<{ turn: string; mark: BoardMark } | null>(null);
  const mark = found?.turn === turn ? found.mark : null;

  /** How far down the list of own horses is; every board starts at the best. */
  const [ownTurn, setOwnTurn] = useState({ board, skip: 0 });
  const skip = ownTurn.board === board ? ownTurn.skip : 0;
  const ownHorses = useOwnHorseStandings({
    category,
    period,
    scope,
    discipline: disciplineName,
    skip,
    take: ownHorsesPerTurn,
    enabled: !hasNoFriends,
  });
  // Horses sold since can leave a later turn past the end of the list: back to the best.
  const left = ownHorses.isFetching ? undefined : ownHorses.data?.total;
  if (skip > 0 && left !== undefined && skip >= left) setOwnTurn({ board, skip: 0 });

  const {
    data: summary,
    isPending: isSummaryPending,
    isLoadingError: isSummaryError,
    error: summaryError,
    refetch: refetchSummary,
  } = useUserRankSummary({ userId: user?.id ?? '' });

  const crests = usePlayerCrests(
    [...champions, ...(data?.entries ?? [])].map(({ ownerId }) => ownerId)
  );

  const [opened, setOpened] = useState<LeaderboardEntryData | null>(null);
  const profile = useLeaderboardHorseProfile(opened?.horseId, opened !== null);
  const viewProfile = useCallback((id: number) => navigate(`/horses/${id}`), [navigate]);

  const turnBoard = (place: number) => {
    setFound(null);
    turnTo(place);
  };
  const findHorse = ({ horseId, rank }: OwnHorseStanding) => {
    const target = turnHolding(rank, Math.max(total, rank));
    const place = target.on === 'board' ? target.from : from;
    setFound({ turn: `${board}|${place}`, mark: { horseId } });
    if (place !== from) turnTo(place);
  };

  /** The space under the stand holds the player's own: one place decides what. */
  const renderOwn = () => {
    // With no friends there is no board to find a horse on, so the rosettes stand there too.
    if (kind === 'player' || (kind === 'horse' && hasNoFriends)) {
      return (
        <RosetteRail
          rankings={summary?.rankings ?? []}
          isLoading={isSummaryPending}
          isError={isSummaryError}
          errorMessage={isSummaryError ? userMessageFor(summaryError).message : undefined}
          onRetry={() => void refetchSummary()}
          onOpenBoard={openCategory}
        />
      );
    }
    if (kind === 'club') {
      return <YourClubPlaces clubs={known?.yourClubs ?? []} period={period} />;
    }
    return (
      <OwnHorses
        category={category}
        board={board}
        data={ownHorses.data}
        isError={ownHorses.isLoadingError}
        onRetry={() => void ownHorses.refetch()}
        onHorsePress={findHorse}
        selectedHorseId={mark?.horseId}
        skip={skip}
        onTurn={(next) => setOwnTurn({ board, skip: next })}
      />
    );
  };

  return (
    <PageContainer
      variant="full"
      padded={false}
      className="leaderboards"
      data-testid="leaderboards-page"
    >
      <div className={`leaderboards__hall leaderboards__hall--${kind}`}>
        <div className="leaderboards__yard">
          <BoardSigns
            category={category}
            discipline={disciplineId}
            onCategoryChange={openCategory}
            onDisciplineChange={(next) => change({ discipline: next })}
          />
          {/* Until the places are known the plinths are only scenery. */}
          <div className="leaderboards__stand" aria-hidden={known ? undefined : true}>
            <WinnersStand
              champions={champions}
              category={category}
              onHorseClick={setOpened}
              crests={crests.crests}
              crestCatalog={crests.catalog}
              mark={mark}
            />
          </div>
          <div className="leaderboards__own">{renderOwn()}</div>
          <PlatformFront className="leaderboards__front" />
        </div>
        <div className="leaderboards__board">
          <ChampionsBoard
            category={category}
            period={period}
            scope={scope}
            discipline={disciplineName}
            data={data}
            // What is shown stays when only a later read failed.
            isError={isError && !isFetching && !data}
            onRetry={() => void refetch()}
            onPeriodChange={(next) => change({ period: next })}
            onScopeChange={(next) => change({ view: next === 'friends' ? next : undefined })}
            onTurn={turnBoard}
            onHorseClick={setOpened}
            crests={crests.crests}
            crestCatalog={crests.catalog}
            mark={mark}
          />
        </div>
      </div>

      <LeaderboardHorseDetailModal
        isOpen={opened !== null}
        onClose={() => setOpened(null)}
        horseData={opened && profile.data ? buildHorseDetail(profile.data, opened) : null}
        isLoading={!!opened?.horseId && profile.isLoading && !profile.isError}
        loadError={
          profile.isError
            ? {
                message: userMessageFor(profile.error).message,
                onRetry: () => void profile.refetch(),
              }
            : null
        }
        onViewFullProfile={viewProfile}
      />
    </PageContainer>
  );
};

export default LeaderboardsPage;
