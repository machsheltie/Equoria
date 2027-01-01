/**
 * CommunityPage — Community Hub (Epic 11 — Community Features)
 *
 * Central hub for all community features, linking to:
 * - Message Board (/message-board): General discussion, art, sales, services, clubs
 * - Clubs (/clubs): Discipline and breed associations with governance
 * - Messages/Inbox (/messages): Direct messaging between players
 * - Hall of Fame (/hall-of-fame): nominated and inducted horses (Equoria-vb1n0)
 *
 * Migrated to the canonical design system (Equoria-o5hub §4 community lane):
 * PageContainer(wide) + PageHeader, Surface semantics for cards/panels,
 * IconBox + GameBadge + text-role classes instead of raw palette colors.
 *
 * Equoria-r4cyk: every displayed stat is backed by a real query and rendered
 * through the four-state contract (FRONTEND_ASYNC_STATE_DOCTRINE §1):
 * pending → skeleton, error → "—" + a visible error bar with a wired retry,
 * success → the real number INCLUDING a real 0. The "Elections open" badge is
 * gated on real election state (GET /api/v1/clubs/elections/open-count) and
 * the Hall of Fame stats come from the real Hall of Fame (GET
 * /api/v1/hall-of-fame, Equoria-vb1n0): its inducted horses and this week's
 * nominees, never every retired horse. No stub literals, no unconditional badges.
 */

import React from 'react';
import { Link } from 'react-router';
import { MessageSquare, Users, Mail, Trophy, ArrowRight, Globe } from 'lucide-react';
import PageHeader from '@/components/layout/PageHeader';
import { PageContainer } from '@/components/layout/PageContainer';
import { Surface } from '@/components/ui/Surface';
import { IconBox } from '@/components/ui/IconBox';
import { GameBadge } from '@/components/ui/game';
import { Skeleton, InlineError, ErrorState } from '@/components/ui/state';
import { forumSections } from '@/lib/api-client';
import { useThreads } from '@/hooks/api/useForum';
import { useUnreadCount, useConversationsCount } from '@/hooks/api/useMessages';
import { useClubs, useOpenElectionsCount } from '@/hooks/api/useClubs';
import { useCommunityActivity } from '@/hooks/api/useUserProgress';
import { useHallOfFame } from '@/hooks/api/useHallOfFame';
import ActivityFeed from '../components/common/ActivityFeed';
import { ActivityType, type Activity } from '../lib/activity-utils';

type CardRole = 'info' | 'accent' | 'success' | 'warning';

/**
 * Four-state model for one hub stat. `value` is only meaningful when the
 * stat is neither pending nor errored (empty-and-zero is only reachable
 * through success — doctrine §1).
 */
interface HubStat {
  label: string;
  isPending: boolean;
  isError: boolean;
  value: number;
}

/** A stat derived from static app config — never pending, never errored. */
const staticStat = (label: string, value: number): HubStat => ({
  label,
  isPending: false,
  isError: false,
  value,
});

/**
 * The stat under the name that fits its count (Equoria-eddrc, Equoria-o48bz):
 * plural while the count is loading or unknown; only a read 1 is singular.
 */
const named = (stat: HubStat, one: string, many: string): HubStat => ({
  ...stat,
  label: !stat.isPending && !stat.isError && stat.value === 1 ? one : many,
});

/**
 * Renders a stat value per the four-state contract: skeleton while pending
 * (announced via role="status"), an honest "—" on error (the page-level
 * stats error bar carries the role="alert" + retry), the real number —
 * including a real 0 — on success.
 */
const StatValue: React.FC<{ stat: HubStat }> = ({ stat }) => {
  if (stat.isPending) {
    return (
      <span role="status" aria-label={`Loading ${stat.label}`} className="inline-block">
        <Skeleton.Rect className="h-5 w-8" />
      </span>
    );
  }
  if (stat.isError) {
    return <span>—</span>;
  }
  return <span>{String(stat.value)}</span>;
};

const CommunityPageContent: React.FC = () => {
  const threadsQuery = useThreads();
  const unreadQuery = useUnreadCount();
  const conversationsQuery = useConversationsCount();
  const clubsQuery = useClubs();
  const openElectionsQuery = useOpenElectionsCount();
  const activityQuery = useCommunityActivity();
  // Hall of Fame (Equoria-vb1n0, owner rulings 2026-10-28): the inducted horses
  // and this week's nominees, from the real Hall of Fame. A retired horse is not
  // an inductee; the Hall of Fame started empty.
  const hallQuery = useHallOfFame();

  const threadsError = Boolean(threadsQuery.error);
  const clubs = clubsQuery.data?.clubs;
  const disciplineCount = clubs?.filter((c) => c.type === 'discipline').length ?? 0;
  const breedCount = clubs?.filter((c) => c.type === 'breed').length ?? 0;

  const hofNominees =
    hallQuery.data?.rounds.reduce((sum, round) => sum + round.nominees.length, 0) ?? 0;

  const stats: Record<string, HubStat> = {
    sections: staticStat('Sections', forumSections.length),
    activeThreads: {
      label: 'Active threads',
      isPending: threadsQuery.isLoading,
      isError: threadsError,
      value: threadsQuery.total,
    },
    disciplineClubs: {
      label: 'Discipline clubs',
      isPending: clubsQuery.isPending,
      isError: clubsQuery.isError,
      value: disciplineCount,
    },
    breedClubs: {
      label: 'Breed clubs',
      isPending: clubsQuery.isPending,
      isError: clubsQuery.isError,
      value: breedCount,
    },
    unread: {
      label: 'Unread',
      isPending: unreadQuery.isPending,
      isError: unreadQuery.isError,
      value: unreadQuery.data?.count ?? 0,
    },
    conversations: {
      label: 'Conversations',
      isPending: conversationsQuery.isPending,
      isError: conversationsQuery.isError,
      value: conversationsQuery.data?.count ?? 0,
    },
    inductees: {
      label: 'Inductees',
      isPending: hallQuery.isPending,
      isError: hallQuery.isError,
      value: hallQuery.data?.inductees.length ?? 0,
    },
    nominees: {
      label: 'Nominees',
      isPending: hallQuery.isPending,
      isError: hallQuery.isError,
      value: hofNominees,
    },
  };

  // "Elections open" badge — present ONLY when the caller's clubs have at
  // least one genuinely-open election (success-gated; pending or errored
  // election state renders no badge, and an errored query joins the shared
  // error bar below).
  const electionsOpen = openElectionsQuery.isSuccess && (openElectionsQuery.data?.count ?? 0) > 0;

  // One shared error bar + retry for every errored stat query. The retry is
  // a real refetch of exactly the queries that failed (doctrine §1). It lives
  // OUTSIDE the link cards because a button nested inside an anchor is
  // invalid interactive markup.
  const statQueries: Array<{ isError: boolean; refetch: () => unknown }> = [
    { isError: threadsError, refetch: threadsQuery.refetch },
    { isError: clubsQuery.isError, refetch: clubsQuery.refetch },
    { isError: unreadQuery.isError, refetch: unreadQuery.refetch },
    { isError: conversationsQuery.isError, refetch: conversationsQuery.refetch },
    { isError: openElectionsQuery.isError, refetch: openElectionsQuery.refetch },
    { isError: hallQuery.isError, refetch: hallQuery.refetch },
  ];
  const erroredStatQueries = statQueries.filter((q) => q.isError);
  const hasStatsError = erroredStatQueries.length > 0;
  const retryStats = () => {
    erroredStatQueries.forEach((q) => {
      void q.refetch();
    });
  };

  const activityData = activityQuery.data ?? [];
  const activities: Activity[] = activityData.map((act) => {
    let type = ActivityType.achievement;
    // forumPost and clubCreated read as achievements (the default).
    if (act.type === 'competitionWin') {
      type = ActivityType.competition;
    }

    return {
      id: String(act.id),
      type,
      timestamp: act.timestamp,
      data: {
        description: act.description,
        ...act.metadata,
      },
    };
  });

  const communityCards: {
    title: string;
    description: string;
    href: string;
    icon: React.ReactNode;
    role: CardRole;
    stats: HubStat[];
    badge?: string;
  }[] = [
    {
      title: 'Message Board',
      description:
        'Join the conversation. General chat, art sharing, horse sales, services, club recruiting, and community venting.',
      href: '/message-board',
      icon: <MessageSquare />,
      role: 'info',
      stats: [stats.sections, named(stats.activeThreads, 'Active thread', 'Active threads')],
    },
    {
      title: 'Clubs',
      description:
        'Find your tribe. Join discipline associations and breed clubs, participate in elections and leaderboards.',
      href: '/clubs',
      icon: <Users />,
      role: 'accent',
      stats: [
        named(stats.disciplineClubs, 'Discipline club', 'Discipline clubs'),
        named(stats.breedClubs, 'Breed club', 'Breed clubs'),
      ],
      badge: electionsOpen ? 'Elections open' : undefined,
    },
    {
      title: 'Messages',
      description:
        'Your inbox. Send and receive direct messages with other stable owners and community members.',
      href: '/messages',
      icon: <Mail />,
      role: 'success',
      stats: [stats.unread, named(stats.conversations, 'Conversation', 'Conversations')],
    },
    {
      title: 'Hall of Fame',
      description:
        'The best of the best. Each week players vote one nominated retired horse into the Hall of Fame.',
      // Equoria-631wc: the Hall of Fame has its own page (/my-stable redirects there).
      href: '/hall-of-fame',
      icon: <Trophy />,
      role: 'warning',
      stats: [
        named(stats.inductees, 'Inductee', 'Inductees'),
        named(stats.nominees, 'Nominee', 'Nominees'),
      ],
    },
  ];

  return (
    <div className="min-h-screen">
      <PageContainer variant="wide" padded={false} className="pb-8">
        <PageHeader
          title="Community"
          subtitle="Connect with stable owners, join clubs, and share your equestrian journey"
          icon={<Globe className="w-5 h-5 text-[var(--gold-400)]" aria-hidden="true" />}
          className="mb-8"
        />

        {/* Shared stats error bar — visible error + wired retry for every
            errored stat query (doctrine §1). Errored tiles render "—". */}
        {hasStatsError && (
          <Surface
            variant="panel"
            className="mb-6 flex flex-wrap items-center justify-between gap-3"
            data-testid="community-stats-error"
          >
            <InlineError message="Some community stats couldn't load. Check your connection and try again." />
            <button
              type="button"
              onClick={retryStats}
              className="text-xs font-semibold underline underline-offset-2 text-role-secondary hover:text-[var(--text-primary)] transition-colors"
            >
              Try again
            </button>
          </Surface>
        )}

        {/* Community Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-10">
          {communityCards.map((card) => (
            <Surface
              key={card.href}
              variant="interactive"
              as={Link}
              to={card.href}
              className="group relative"
              data-testid={`community-card-${card.href.replace('/', '')}`}
            >
              {card.badge && (
                <GameBadge className="absolute top-4 right-4 text-[10px]">{card.badge}</GameBadge>
              )}

              <IconBox variant={card.role} size="lg" className="mb-4">
                {card.icon}
              </IconBox>

              <h2 className="text-base font-bold text-role-primary mb-1.5">{card.title}</h2>
              <p className="text-xs text-role-muted leading-relaxed mb-4">{card.description}</p>

              <div className="flex gap-4 mb-4">
                {card.stats.map((stat) => (
                  <div key={stat.label}>
                    <div className="text-lg font-bold text-role-secondary">
                      <StatValue stat={stat} />
                    </div>
                    <div className="text-[10px] text-role-muted uppercase tracking-wide">
                      {stat.label}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-1 text-xs text-role-muted group-hover:text-[var(--text-secondary)] transition-colors">
                Open
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </Surface>
          ))}
        </div>

        {/* Community Stats Banner — every value real, four-state rendered */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-10">
          {[
            {
              stat: named(stats.activeThreads, 'Active Thread', 'Active Threads'),
              icon: <MessageSquare className="w-4 h-4" />,
            },
            {
              stat: named(stats.disciplineClubs, 'Discipline Club', 'Discipline Clubs'),
              icon: <Trophy className="w-4 h-4" />,
            },
            {
              stat: named(stats.breedClubs, 'Breed Club', 'Breed Clubs'),
              icon: <Users className="w-4 h-4" />,
            },
            {
              stat: named(stats.unread, 'Unread Message', 'Unread Messages'),
              icon: <Mail className="w-4 h-4" />,
            },
          ].map(({ stat, icon }) => (
            <Surface key={stat.label} variant="panel" className="text-center">
              <div className="flex justify-center mb-1 text-role-muted">{icon}</div>
              <div className="text-xl font-bold text-role-secondary">
                <StatValue stat={stat} />
              </div>
              <div className="text-[10px] text-role-muted uppercase tracking-wide mt-0.5">
                {stat.label}
              </div>
            </Surface>
          ))}
        </div>

        {/* Recent Activity Feed — four-state: a failed fetch renders a real
            error + retry, never the "community is quiet" empty lie. */}
        <Surface variant="panel" className="mb-10">
          <div className="flex items-center gap-3 mb-6">
            <Globe className="w-5 h-5 text-[var(--gold-400)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-role-secondary uppercase tracking-wide">
              Recent Community Activity
            </h2>
          </div>
          {activityQuery.isError ? (
            <ErrorState
              title="Couldn't load community activity"
              message="Check your connection and try again."
              retry={{
                label: 'Try Again',
                onClick: () => {
                  void activityQuery.refetch();
                },
              }}
            />
          ) : (
            <ActivityFeed
              activities={activities}
              title=""
              maxItems={10}
              showViewAll={false}
              size="md"
              isLoading={activityQuery.isPending}
              emptyMessage="The community is quiet... for now. Start a discussion or join a club!"
            />
          )}
        </Surface>
      </PageContainer>
    </div>
  );
};

const CommunityPage: React.FC = () => {
  return <CommunityPageContent />;
};

export default CommunityPage;
