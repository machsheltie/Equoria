/**
 * ClubsPage — Clubs System (Epic 11 + 19B-3)
 *
 * Three-tab structure:
 *   - Discipline Clubs tab: list + join
 *   - Breed Clubs tab: list + join
 *   - My Club tab: memberships, active elections, club leaderboard, create club
 *
 * All data live via useClubs / useMyClubs / useClubElections / useVote / useNominate hooks.
 *
 * Decomposed under Equoria-m0ye2: the sub-components (ElectionCard,
 * TransferLeadershipModal, MyClubTab, ClubElectionsSection, ClubGrid) and
 * constants/helpers live under `pages/clubs/`. This file is now the thin
 * page composition only — tab state plus the three top-level club queries.
 *
 * Migrated to the canonical design system (Equoria-o5hub community lane):
 * PageContainer(wide) + PageHeader (hero header removed — operational page).
 */

import React, { useState } from 'react';
import { Link } from 'react-router';
import { Users } from 'lucide-react';
import PageHeader from '@/components/layout/PageHeader';
import { PageContainer } from '@/components/layout/PageContainer';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/game';
import { useClubs } from '@/hooks/api/useClubs';
import { tabsConfig, type ClubsTab } from './clubs/constants';
import { ClubGrid } from './clubs/ClubGrid';
import { MyClubTab } from './clubs/MyClubTab';

/** What ClubGrid needs to offer the next page of a club list. */
const moreOf = (q: ReturnType<typeof useClubs>) => ({
  hasMore: q.hasNextPage,
  failed: q.isFetchNextPageError,
  error: q.error,
  pending: q.isFetchingNextPage,
  onMore: () => void q.fetchNextPage(),
});

const ClubsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ClubsTab>('discipline');

  const disciplineQuery = useClubs('discipline');
  const breedQuery = useClubs('breed');
  const {
    data: disciplineData,
    isLoading: discLoading,
    isError: discError,
    error: discErrorObj,
    refetch: refetchDiscipline,
  } = disciplineQuery;
  const {
    data: breedData,
    isLoading: breedLoading,
    isError: breedError,
    error: breedErrorObj,
    refetch: refetchBreed,
  } = breedQuery;
  const {
    data: allData,
    isPending: allPending,
    isError: allError,
    hasNextPage: allHasMore,
  } = useClubs();

  const disciplineClubs = disciplineData?.clubs ?? [];
  const breedClubs = breedData?.clubs ?? [];
  const totalClubs = allData?.clubs.length ?? 0;

  return (
    <div className="min-h-screen">
      <PageContainer variant="wide" padded={false} className="pb-8">
        <PageHeader
          title="Clubs"
          subtitle="Join discipline associations and breed clubs"
          icon={<Users className="w-5 h-5 text-[var(--gold-400)]" aria-hidden="true" />}
          breadcrumbs={
            <div className="clubs-breadcrumbs flex items-center gap-2">
              <Link to="/" className="hover:text-[var(--text-primary)] transition-colors">
                Home
              </Link>
              <span>/</span>
              <Link to="/community" className="hover:text-[var(--text-primary)] transition-colors">
                Community
              </Link>
              <span>/</span>
              <span className="text-[var(--text-primary)]">Clubs</span>
            </div>
          }
          metadata={
            <span className="inline-flex items-center gap-2">
              <Users className="w-4 h-4" aria-hidden="true" />
              {/* '…' only while loading; '—' when the count is unknown; a real 0 is 0 (§4). */}
              <span>
                {allPending
                  ? '…'
                  : allError
                    ? '—'
                    : `${totalClubs}${allHasMore ? '+' : ''} clubs total`}
              </span>
            </span>
          }
          className="mb-6"
        />

        {/* Tab Navigation + Content — CanonicalTabs underline variant (Equoria-o5hub.11) */}
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as ClubsTab)}>
          <TabsList aria-label="Club categories" data-testid="club-tabs">
            {tabsConfig.map((tab) => (
              <TabsTrigger
                key={tab.id}
                value={tab.id}
                className="gap-2"
                data-testid={`tab-${tab.id}`}
              >
                {tab.icon}
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="discipline">
            <ClubGrid
              clubs={disciplineClubs}
              isLoading={discLoading}
              isError={discError && !disciplineData}
              error={discErrorObj}
              onRetry={refetchDiscipline}
              more={moreOf(disciplineQuery)}
              testPrefix="discipline"
            />
          </TabsContent>
          <TabsContent value="breed">
            <ClubGrid
              clubs={breedClubs}
              isLoading={breedLoading}
              isError={breedError && !breedData}
              error={breedErrorObj}
              onRetry={refetchBreed}
              more={moreOf(breedQuery)}
              testPrefix="breed"
            />
          </TabsContent>
          <TabsContent value="my-club">
            <MyClubTab />
          </TabsContent>
        </Tabs>
      </PageContainer>
    </div>
  );
};

export default ClubsPage;
