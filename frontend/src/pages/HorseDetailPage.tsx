/**
 * Horse Detail Page
 *
 * Displays comprehensive information about a specific horse including:
 * - Basic profile (name, age, breed, image)
 * - Detailed statistics
 * - Discipline scores
 * - Genetic traits
 * - Training system with discipline selection and session management
 * - Show Results tab (ShowResultsTab — the horse's show record, paged)
 *
 * Story 3.2: Horse Detail View - AC-1 through AC-5
 * Story 4-1: Training Session Interface - Task 6
 * Equoria-kdduk (2026-05-29): per-tab files extracted to
 *   `pages/horse-detail/` and `max-lines: 600` is enforced on
 *   `pages/**\/*.tsx` to prevent re-bloat.
 */

import React, { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router';
import { useHorseTab } from '@/hooks/useHorseTab';
import { Button } from '@/components/ui/button';
import { PageContainer } from '@/components/layout/PageContainer';
import { Surface } from '@/components/ui/Surface';
import { ErrorState } from '@/components/ui/state';
import { actionMessageFor, delistHorseRefused } from '@/lib/http/actionMessage';
import {
  Star,
  Trophy,
  Award,
  Users,
  Loader2,
  Ruler,
  GitBranch,
  GitFork,
  Tag,
  ShoppingCart,
  Wind,
  Dumbbell,
  TrendingUp,
  ArrowLeft,
} from 'lucide-react';
import { useHorse } from '../hooks/api/useHorses';
// Visitor mode (owner ruling q205; coordinator directive 2026-10-28): another
// player's horse opens this SAME page, formatted the same, read-only, with the
// visitor tabs only. The sections read the visit through HorseVisitContext.
import { useHorseVisit } from '../hooks/api/useStuds';
import { HorseVisitContext } from './horse-detail/horseVisitContext';
import { normalizeHorseVisit } from './horse-detail/normalizeHorseVisit';
// Canonical Radix-backed tabs (Equoria-o5hub.11, DECISIONS.md §6)
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/game';
// The tab bar's darker backing (Equoria-oey96.77, owner ruling q348)
import '@/styles/horseCare.css';
import ConformationTab from '../components/horse/ConformationTab';
// Equoria-aa6b — walk/trot/canter/gallop + breed-specific gait scores tab
import GaitsTab from '../components/horse/GaitsTab';
// Equoria-876o — reference modal for the 12 temperament definitions
import TemperamentReferenceModal from '../components/horse/TemperamentReferenceModal';
import { SkeletonBase } from '@/components/ui/SkeletonCard';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRiders } from '@/hooks/api/useRiders';
import { useDelistHorse } from '@/hooks/api/useMarketplace';
import { useSaleNow } from '@/hooks/api/useLeftPurchase';
// Competition history (Story 5-3)
import ShowResultsTab from './horse-detail/ShowResultsTab';
import PrestigeSection from './horse-detail/PrestigeSection';
import { isTooOldToTrain } from '@/lib/horseAgePolicy';
import { isUnnamed } from '@/lib/horseNamePolicy';
import { rosterReturnPath, rosterReturnState } from '@/lib/rosterPlace';
// Shared types for page + lazy tabs
import type { Horse } from './horse-detail/HorseDetailPageTypes';
import { normalizeHorseDetail } from './horse-detail/normalizeHorseDetail';
// Equoria-kdduk — small per-tab components extracted to keep this page <600 lines
import { type TabType } from './horse-detail/statHelpers';
import HorseProfileCard from './horse-detail/HorseProfileCard';
import OverviewTab from './horse-detail/OverviewTab';
import DisciplinesTab from './horse-detail/DisciplinesTab';
import ProgressionTab from './horse-detail/ProgressionTab';
import PedigreeTab from './horse-detail/PedigreeTab';
import HorseOffspringList from './horse-detail/HorseOffspringList';
import TackTab from './horse-detail/TackTab';
import StudSaleTab from './horse-detail/StudSaleTab';
import RiderPickerModal from './horse-detail/RiderPickerModal';
import HorseActionBar from './horse-detail/HorseActionBar';
import ListForSaleModal from './horse-detail/ListForSaleModal';
import NominateHallOfFameButton from '@/components/horse/NominateHallOfFameButton';
import FoalBirthCard from '@/components/horse/FoalBirthCard';
import { horseAgeDays, youngHorseDays } from '@/lib/horseAgeWords';
// Equoria-o5hub.5 (D-24) — contextual bottom-action slot owned by
// DashboardLayout. Falls back to in-place rendering when no layout provider
// is mounted (direct page renders in tests).
import { ContextualBottomActions } from '@/components/layout/ContextualBottomActions';

// Heavy tab sub-panels — lazy loaded so they only enter the bundle when first selected
const GeneticsTab = lazy(() => import('./horse-detail/GeneticsTab'));
const TrainingTab = lazy(() => import('./horse-detail/TrainingTab'));

// Shared Suspense fallback for the lazy-loaded tab panels
const lazyTabFallback = (
  <div className="flex items-center justify-center py-12">
    <Loader2 className="w-8 h-8 animate-spin text-[var(--gold-primary)]" />
  </div>
);

const visitorTabs: ReadonlySet<TabType> = new Set<TabType>([
  'overview',
  'disciplines',
  'genetics',
  'conformation',
  'gaits',
  'show-results',
  'pedigree',
  'progeny',
  'stud-sale',
]);

const HorseDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useHorseTab();
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [showRiderPicker, setShowRiderPicker] = useState(false);
  const [showListModal, setShowListModal] = useState(false);
  // Equoria-876o — temperament reference modal trigger
  const [showTemperamentReference, setShowTemperamentReference] = useState(false);

  const delistHorseMutation = useDelistHorse();

  // Auth — needed to fetch user's riders
  const { user } = useAuth();

  // Rider assignment (Story 15-5) — list query lives here so the page can
  // show the picker quickly; the assign-mutation lives inside RiderPickerModal.
  const {
    data: riders,
    isLoading: ridersLoading,
    refetch: refetchRiders,
  } = useUserRiders(user?.id ?? 0);

  // Fetch horse data — use `horseRaw` so the normalized copy can be named `horse` below,
  // keeping all downstream JSX references unchanged.
  const { data: horseRaw, isLoading, isError, error, refetch } = useHorse(Number(id));

  // Not the player's own horse (the owner-only read answers 404): read the
  // visitor view instead. A missing horse is 404 there too.
  const notOwn = isError && error?.statusCode === 404;
  const visit = useHorseVisit(Number(id), notOwn);
  // Her own read holds nothing for a horse that is not hers, so it is asked again each
  // time she comes back to the window. The visit this page has drawn stays on screen
  // meanwhile, and when that read fails (Equoria-ntb0f). Only that one: a visit left in the
  // cache from an earlier opening may be of a horse that is hers by now.
  const [drawnVisitId, setDrawnVisitId] = useState<string>();
  const drawsVisit = notOwn && visit.data?.isOwn === false;
  const heldId = drawsVisit ? id : drawnVisitId === id ? drawnVisitId : undefined;
  if (heldId !== drawnVisitId) setDrawnVisitId(heldId);
  const visitIsHeld = heldId !== undefined && !horseRaw && visit.data?.isOwn === false;
  // Kept here: a purchase can turn the horse into her own, which redraws the whole page.
  const { sale, gone: saleGone, gonePress } = useSaleNow(Number(id));

  // Sire lookup for the in-foal panel (B6, Equoria-ta4s). useHorse() is
  // disabled when its argument is falsy (`enabled: Boolean(horseId)`), so
  // 0 here means "not pregnant or sire not yet known — skip the fetch."
  const pregnancySireId = horseRaw?.pregnancySireId ?? 0;
  const { data: sireHorse } = useHorse(Number(pregnancySireId) || 0);

  // Visitor mode only for a horse that is not hers: a visit that says the
  // horse is her own never opens the read-only page (it is an error below).
  const visited = (notOwn || visitIsHeld) && visit.data && !visit.data.isOwn ? visit.data : null;
  // Something asked after the visit may know better whether the horse is for sale.
  const visitData = useMemo(
    () =>
      visited && sale !== undefined
        ? { ...visited, forSale: sale !== null, salePrice: sale?.price ?? null }
        : visited,
    [visited, sale]
  );

  // Loading state — detail page skeleton (name, stall, stats)
  if ((!visitIsHeld && isLoading) || (notOwn && visit.isPending)) {
    return (
      <div className="min-h-screen" aria-label="Loading horse details">
        <PageContainer variant="wide">
          {/* A phone has no "‹ Stable" link on this page, so the way back is here. */}
          <Link
            to={rosterReturnPath()}
            state={rosterReturnState()}
            className="md:hidden inline-flex items-center gap-2 text-sm text-[var(--text-secondary)] mb-4"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Horse List
          </Link>
          <div className="space-y-6">
            {/* Name and show record */}
            <div className="space-y-3">
              <SkeletonBase className="h-8 w-64 max-w-full" rounded="full" />
              <SkeletonBase className="h-4 w-48 max-w-full" rounded="full" />
              <SkeletonBase className="h-4 w-56 max-w-full" rounded="full" />
            </div>
            {/* The stall, in the shape it is shown: 4:3 on a phone */}
            <SkeletonBase className="stall-picture__waiting" rounded="lg" />
            {/* The ten stats */}
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3">
              {[...Array(10)].map((_, i) => (
                <SkeletonBase key={i} className="h-24 w-full" rounded="md" />
              ))}
            </div>
          </div>
        </PageContainer>
      </div>
    );
  }

  // Error state — canonical ErrorState (D-16). retry/backLink labels flow
  // through to ErrorCard (Equoria-o5hub ratchet: retryLabel/goHomeLabel
  // passthrough), so this flow keeps its "Retry" / "Back to Horse List" copy.
  // Retry is omitted for the 404 case (retrying a non-existent id is a no-op).
  // A horse the page holds stays up, with what was typed, when a later read fails;
  // an answer that it is not hers (404) is believed (Equoria-aqxv4.6).
  if (!visitData && (notOwn || !horseRaw)) {
    // A horse that is not hers was looked up as a visitor: only that read's
    // own 404 means the horse does not exist.
    const isNotFound = notOwn
      ? visit.error?.statusCode === 404
      : error?.message === 'Horse not found';
    // A visit that says he is her own: her own read is the one to ask again.
    const asksVisit = notOwn && !visit.data?.isOwn;
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <ErrorState
          severity="page"
          title={isNotFound ? 'Horse Not Found' : 'Error Loading Horse'}
          message={
            isNotFound
              ? 'The horse you are looking for does not exist or has been removed.'
              : 'An error occurred while loading the horse details. Please try again.'
          }
          retry={
            isNotFound
              ? undefined
              : { label: 'Retry', onClick: () => (asksVisit ? visit.refetch() : refetch()) }
          }
          backLink={{
            label: 'Back to Horse List',
            onClick: () => navigate(rosterReturnPath(), { state: rosterReturnState() }),
          }}
          className="w-full"
        />
      </div>
    );
  }

  // Normalize horse data — produces a NEW object so the React Query cache is never mutated.
  // Shadows `horseRaw` so all downstream JSX references stay unchanged.
  const horse: Horse = visitData ? normalizeHorseVisit(visitData) : normalizeHorseDetail(horseRaw!);
  const isVisitor = visitData !== null;

  // Tab configuration
  const allTabs: { id: TabType; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <Star className="w-4 h-4" /> },
    { id: 'disciplines', label: 'Disciplines', icon: <Trophy className="w-4 h-4" /> },
    { id: 'genetics', label: 'Genetics', icon: <Users className="w-4 h-4" /> },
    // No Coat tab (owner request 2026-10-28, Equoria-qzr6a): colour and
    // markings read in the Overview's Horse Details; tested colour genetics
    // live in the Genetics tab.
    { id: 'conformation', label: 'Conformation', icon: <Ruler className="w-4 h-4" /> },
    { id: 'gaits', label: 'Gaits', icon: <Wind className="w-4 h-4" /> },
    { id: 'progression', label: 'Progression', icon: <TrendingUp className="w-4 h-4" /> },
    { id: 'training', label: 'Training', icon: <Dumbbell className="w-4 h-4" /> },
    { id: 'show-results', label: 'Show Results', icon: <Award className="w-4 h-4" /> },
    { id: 'pedigree', label: 'Pedigree', icon: <GitBranch className="w-4 h-4" /> },
    { id: 'progeny', label: 'Progeny', icon: <GitFork className="w-4 h-4" /> },
    { id: 'tack', label: 'Tack', icon: <ShoppingCart className="w-4 h-4" /> },
    { id: 'stud-sale', label: 'Stud / Sale', icon: <Tag className="w-4 h-4" /> },
  ];
  // Progression, Training, and Tack are owner-only.
  const tabs = isVisitor ? allTabs.filter((tab) => visitorTabs.has(tab.id)) : allTabs;
  // A same-route visit can retain the preceding horse's selected tab.
  const visibleTab = isVisitor && !visitorTabs.has(activeTab) ? 'overview' : activeTab;

  return (
    <HorseVisitContext.Provider value={visitData}>
      {/* No bottom padding here: while HorseActionBar is registered, the
       DashboardLayout contextual slot reserves nav+actions space via
       --content-bottom-reserve (Equoria-o5hub.5) — the old pb-20 was the
       manual clearance for the bar's former fixed positioning. */}
      <div className="min-h-screen">
        {/* PageContainer wide (D §1): replaces the local max-w-7xl + px wrapper —
          horizontal gutters belong to the DashboardLayout shell. */}
        <PageContainer variant="wide">
          {/* Equoria-c72yq (Q-DESK-858 A): the first time the player opens a new foal. */}
          <FoalBirthCard
            horseId={horse.id}
            breed={horse.breed}
            eligible={!isVisitor && (horseAgeDays(horse.dateOfBirth) ?? Infinity) < youngHorseDays}
          />
          {/* Header — the back link now renders inside HorseProfileCard's
            EntityHeader (D-01 identity header). */}
          <div className="mb-6">
            {!isVisitor && (
              <NominateHallOfFameButton
                horseId={horse.id}
                horseName={horse.name}
                ageYears={horse.ageYears}
              />
            )}
            {/* Horse Profile Card */}
            <HorseProfileCard
              horse={horse}
              sireName={sireHorse?.name ?? null}
              isEditing={isEditing}
              editName={editName}
              onStartEdit={() => {
                // Equoria-4fnro: an unnamed horse opens an EMPTY field.
                setEditName(isUnnamed(horse.name) ? '' : horse.name);
                setIsEditing(true);
              }}
              onCancelEdit={() => setIsEditing(false)}
              onChangeEditName={setEditName}
              refetch={refetch}
            />
          </div>

          {/* Owner ruling 2026-10-28 (Equoria-k8wxl): Train and Enter Competition
            live only in the Quick Actions bar at the bottom of the page; this
            row keeps View Parents. Old contract: the two gold buttons sat here
            (DESIGN.md's One Gold Action exception, 2026-08-14). */}
          <div className="flex flex-wrap justify-center gap-3 mb-6">
            {horse.parentIds?.sireId && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => navigate(`/horses/${horse.parentIds!.sireId}`)}
              >
                <Users className="w-4 h-4" />
                View Parents
              </Button>
            )}
          </div>

          {/* Tab Navigation + Content — CanonicalTabs underline variant (Equoria-o5hub.11).
            Radix unmounts inactive TabsContent by default, preserving the prior
            lazy "render only the active tab" behavior. */}
          <Surface variant="panel" className="p-0 mb-6">
            <Tabs
              value={visibleTab}
              onValueChange={(v) => {
                const next = tabs.find((tab) => tab.id === v);
                if (next) setActiveTab(next.id);
              }}
            >
              {/* Darker backing behind the tab bar only (Equoria-oey96.77, owner
                ruling q348). It sits on this wrapper, not the list, because the
                list's overflow edge-fade mask would fade a backing on the list
                away at exactly the edge tabs it is meant to help. */}
              <div className="horse-detail-tabs">
                <TabsList aria-label="Horse details tabs">
                  {tabs.map((tab) => (
                    <TabsTrigger key={tab.id} value={tab.id}>
                      <span className="inline-flex items-center mr-2" aria-hidden="true">
                        {tab.icon}
                      </span>
                      {tab.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>
              <TabsContent value="overview" className="horse-detail-section mt-0 p-6">
                <OverviewTab
                  horse={horse}
                  onOpenTemperamentReference={() => setShowTemperamentReference(true)}
                  onAssignRider={isVisitor ? undefined : () => setShowRiderPicker(true)}
                />
              </TabsContent>
              <TabsContent value="disciplines" className="horse-detail-section mt-0 p-6">
                <DisciplinesTab horse={horse} />
              </TabsContent>
              <TabsContent value="genetics" className="horse-detail-section mt-0 p-6">
                <Suspense fallback={lazyTabFallback}>
                  <GeneticsTab horse={horse} />
                </Suspense>
              </TabsContent>
              <TabsContent value="conformation" className="horse-detail-section mt-0 p-6">
                {/* Equoria-uvgsz (audit HP-06): the horse's breed, so the tab can
                    compare its scores with the breed average. */}
                <ConformationTab horseId={horse.id} breedId={horse.breedId} />
              </TabsContent>
              <TabsContent value="gaits" className="horse-detail-section mt-0 p-6">
                <GaitsTab horseId={horse.id} />
              </TabsContent>
              <TabsContent value="progression" className="horse-detail-section mt-0 p-6">
                <ProgressionTab horse={horse} />
              </TabsContent>
              <TabsContent value="training" className="horse-detail-section mt-0 p-6">
                <Suspense fallback={lazyTabFallback}>
                  <TrainingTab horse={horse} />
                </Suspense>
              </TabsContent>
              <TabsContent value="show-results" className="horse-detail-section mt-0 p-6">
                {/* Equoria-2eylq (Q-DESK-850 A): the horse's Prestige; visitors see it too (Q-DESK-918 B). */}
                <PrestigeSection horseId={horse.id} retired={isTooOldToTrain(horse.ageYears)} />
                <ShowResultsTab horseId={horse.id} />
              </TabsContent>
              <TabsContent value="pedigree" className="horse-detail-section mt-0 p-6">
                <PedigreeTab horse={horse} />
              </TabsContent>
              <TabsContent value="progeny" className="horse-detail-section mt-0 p-6">
                <HorseOffspringList horse={horse} />
              </TabsContent>
              <TabsContent value="tack" className="horse-detail-section mt-0 p-6">
                <TackTab horse={horse} />
              </TabsContent>
              <TabsContent value="stud-sale" className="horse-detail-section mt-0 p-6">
                <StudSaleTab
                  horse={horse}
                  saleGone={saleGone}
                  saleGonePress={gonePress}
                  onListForSale={() => setShowListModal(true)}
                  onDelist={() =>
                    delistHorseMutation.mutate(horse.id, { onSuccess: () => refetch() })
                  }
                  isDelisting={delistHorseMutation.isPending}
                  delistError={
                    delistHorseMutation.isError
                      ? actionMessageFor(delistHorseMutation.error, delistHorseRefused)
                      : undefined
                  }
                />
              </TabsContent>
            </Tabs>
          </Surface>
        </PageContainer>

        {/* Equoria-876o — Temperament Reference Modal */}
        <TemperamentReferenceModal
          isOpen={showTemperamentReference}
          onClose={() => setShowTemperamentReference(false)}
          highlightTemperament={horse.temperament ?? null}
        />

        {/* Rider Picker Modal (Story 15-5) */}
        {!isVisitor && (
          <RiderPickerModal
            isOpen={showRiderPicker}
            onClose={() => setShowRiderPicker(false)}
            horseId={horse.id}
            horseName={horse.name}
            riders={riders}
            isLoading={ridersLoading}
            onRetry={() => void refetchRiders()}
          />
        )}

        {/* Story 12-5 — Bottom Action Bar, registered into the DashboardLayout
          contextual slot (Equoria-o5hub.5 / D-24). The slot positions it above
          BottomNav on mobile and at the viewport bottom on desktop; without a
          provider (test renders) the bar renders here in place. */}
        {!isVisitor && (
          <ContextualBottomActions>
            <HorseActionBar
              horse={horse}
              onAssignRider={() => setShowRiderPicker(true)}
              onListForSale={() => setShowListModal(true)}
              refetch={refetch}
            />
          </ContextualBottomActions>
        )}

        {/* List for Sale Modal */}
        {!isVisitor && (
          <ListForSaleModal
            isOpen={showListModal}
            onClose={() => setShowListModal(false)}
            horseId={horse.id}
            horseName={horse.name}
            onSuccess={refetch}
          />
        )}
      </div>
    </HorseVisitContext.Provider>
  );
};

// Tab components are extracted to ./horse-detail/* (Equoria-kdduk).

export default HorseDetailPage;
