/**
 * MyRidersDashboard Component (Epic 9C — Story 9C-2)
 *
 * Dashboard for managing all hired riders and their horse assignments.
 * Displays:
 * - Slot usage ("3 of 4 rider slots used", the limit read from the server)
 * - Rider cards with personality, star level, assignment status
 * - Expandable career + discovery panels
 *
 * Mirrors MyGroomsDashboard.tsx for the Rider System.
 */

import React, { useRef, useState } from 'react';
import { Users, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { userMessageFor } from '@/lib/http/userMessage';
import {
  actionMessageFor,
  assignStaffRefusalCodes,
  assignStaffRefused,
} from '@/lib/http/actionMessage';
import { SkeletonBase } from '@/components/ui/SkeletonCard';
import { ErrorState, InlineError } from '@/components/ui/state';
import RiderPersonalityBadge from './RiderPersonalityBadge';
import RiderCareerPanel from './RiderCareerPanel';
import RiderDiscoveryPanel from './RiderDiscoveryPanel';
import RiderAssignmentCard from './RiderAssignmentCard';
import RiderDismissControl from './RiderDismissControl';
import {
  useUserRiders,
  useRiderAssignments,
  useDeleteRiderAssignment,
  useAssignRider,
  useDismissRider,
  useRiderRosterLimit,
  type Rider,
  type RiderAssignment,
} from '@/hooks/api/useRiders';
import { useHorses } from '@/hooks/api/useHorses';
import { getBreedName } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { HorseToReturnTo } from '@/hooks/useCameFromHorse';
import HorsePickerDialog from '@/components/common/HorsePickerDialog';
import { isTooOldToTrain, isTooYoungToTrain } from '@/lib/horseAgePolicy';
import ListReloadNotice from '@/components/common/ListReloadNotice';
import StaffAssignedNews from '@/components/common/StaffAssignedNews';
import StaffLevelStars from '@/components/common/StaffLevelStars';

interface MyRidersDashboardProps {
  // Auth user id is a UUID string (Equoria-ai6pw / phv9p). It is forwarded
  // straight into useUserRiders → /api/riders/user/:id, so it must NOT be
  // narrowed to number — doing so produced the phv9p NaN regression.
  userId: string;
  ridersData?: Rider[];
  assignmentsData?: RiderAssignment[];
  onBrowseMarketplace?: () => void;
  /** The horse the player came from (?horseId=): first in the assign list. */
  viewedHorseId?: number;
  /** That horse, once it is known to be hers: the way back to it. */
  backTo?: HorseToReturnTo;
}

const MyRidersDashboard: React.FC<MyRidersDashboardProps> = ({
  userId,
  ridersData,
  assignmentsData,
  onBrowseMarketplace,
  viewedHorseId,
  backTo,
}) => {
  // The rider limit comes from the server, which enforces it at hire. Unknown while
  // loading or after a failed read: an em dash, never a guessed number.
  const rosterLimit = useRiderRosterLimit();
  const riderSlotCap = rosterLimit.data?.rosterCap ?? null;
  // The rider the horse picker is for: kept while the picker closes.
  const [assignFor, setAssignFor] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  // The horse just given to a rider, and when.
  const [given, setGiven] = useState<{
    riderId: number;
    horse: HorseToReturnTo;
    at: number;
  } | null>(null);
  const slotsRef = useRef<HTMLDivElement>(null);
  const [expandedRiderId, setExpandedRiderId] = useState<number | null>(null);
  const [expandedSection, setExpandedSection] = useState<'career' | 'discovery'>('career');

  // isError/error/refetch are destructured so the dashboard renders a real ERROR
  // state (below) instead of collapsing a failed fetch into the "No Riders Hired"
  // empty (FRONTEND_ASYNC_STATE_DOCTRINE §1, mirror of Equoria-mljz9).
  const {
    data: ridersResponse,
    isLoading: ridersLoading,
    isError: ridersIsError,
    error: ridersError,
    errorUpdatedAt: ridersFailedAt,
    refetch: refetchRiders,
  } = useUserRiders(userId);
  const {
    data: assignmentsResponse,
    isLoading: assignmentsLoading,
    isError: assignmentsIsError,
    error: assignmentsError,
    errorUpdatedAt: assignmentsFailedAt,
    dataUpdatedAt: assignmentsReadAt,
    refetch: refetchAssignments,
  } = useRiderAssignments();
  const unassignMutation = useDeleteRiderAssignment();
  const assignMutation = useAssignRider();
  const dismissMutation = useDismissRider();
  const horsesQuery = useHorses();
  // A horse is ridden from 3, so a younger one is not offered (Equoria-ole5g), nor a
  // retired one unless she is in foal, as the server allows (Equoria-ot67t).
  const allHorses = (horsesQuery.data ?? []).filter(
    (horse) =>
      !isTooYoungToTrain(horse.age) && (!isTooOldToTrain(horse.age) || horse.inFoal === true)
  );
  const horses = [
    ...allHorses.filter((horse) => horse.id === viewedHorseId),
    ...allHorses.filter((horse) => horse.id !== viewedHorseId),
  ];

  const finalRiders = ridersData ?? ridersResponse ?? [];
  const finalAssignments = assignmentsData ?? assignmentsResponse ?? [];
  const readFailed = !ridersData && (ridersIsError || assignmentsIsError);
  const hasCards = finalRiders.length > 0 && assignmentsResponse !== undefined;

  if (!ridersData && (ridersLoading || assignmentsLoading)) {
    return (
      <div className="space-y-3 p-4" aria-label="Loading riders">
        {[...Array(3)].map((_, i) => (
          <div
            key={i}
            className="rounded-xl p-4 space-y-3"
            style={{
              background: 'var(--glass-surface-bg)',
              border: '1px solid var(--border-muted)',
            }}
          >
            <div className="flex items-center gap-3">
              <SkeletonBase className="w-10 h-10 flex-shrink-0" rounded="full" />
              <div className="flex-1 space-y-2">
                <SkeletonBase className="h-4 w-1/3" rounded="full" />
                <SkeletonBase className="h-3 w-1/4" rounded="full" />
              </div>
              <SkeletonBase className="h-6 w-16" rounded="full" />
            </div>
            <SkeletonBase className="h-2 w-full" rounded="full" />
          </div>
        ))}
      </div>
    );
  }

  // Error state — ERROR before EMPTY (FRONTEND_ASYNC_STATE_DOCTRINE §1, mirror of
  // Equoria-mljz9). A failed riders/assignments fetch defaults finalRiders /
  // finalAssignments to [] and would otherwise fall through to the "No Riders
  // Hired" empty — a lie on a failed load. Riders + assignments collapse into ONE
  // error because a partial render on an assignments-only failure would fabricate
  // "No horse assigned" for every rider (§4) — the honest error avoids that.
  // Self-fetch path only (gated on !ridersData, like the loading gate): a
  // props-injecting parent owns the states. Retry refetches both; copy comes from
  // userMessageFor so no raw server body leaks (§3).
  // Only for lists never read, or saved with nobody on them: a failed reload keeps the cards
  // and says so above them, as My Trainers does (Equoria-hxt2t).
  if (readFailed && !hasCards) {
    const { message, retryable } = userMessageFor(ridersError ?? assignmentsError);
    return (
      <ErrorState
        title="Couldn't load your riders"
        message={message}
        retry={
          retryable
            ? {
                label: 'Try Again',
                onClick: () => {
                  void refetchRiders();
                  void refetchAssignments();
                },
              }
            : undefined
        }
      />
    );
  }

  if (finalRiders.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center min-h-64 p-8 text-center"
        data-testid="no-riders-state"
      >
        <Users
          className="w-14 h-14 mb-4 opacity-30"
          style={{ color: 'var(--celestial-primary)' }}
        />
        <h2 className="text-lg font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>
          No Riders Hired
        </h2>
        <p className="text-sm mb-4 max-w-sm" style={{ color: 'var(--text-muted)' }}>
          Browse the rider marketplace to find skilled riders for your competition horses.
        </p>
        <Button type="button" onClick={onBrowseMarketplace}>
          Browse Rider Marketplace
        </Button>
      </div>
    );
  }

  const getRiderAssignments = (riderId: number): RiderAssignment[] =>
    finalAssignments.filter((a) => a.riderId === riderId && a.isActive);

  const unassignedCount = finalRiders.filter((r) => getRiderAssignments(r.id).length === 0).length;
  const slotsUsed = finalRiders.length;

  const handleAssignClick = (riderId: number) => {
    // A refusal from an earlier picker visit must not greet the next one.
    assignMutation.reset();
    setGiven(null);
    setAssignFor(riderId);
    setPickerOpen(true);
  };

  const handlePick = (riderId: number, horse: { id: number; name?: string | null }) => {
    assignMutation.mutate(
      { riderId, horseId: horse.id },
      {
        onSuccess: () => {
          setPickerOpen(false);
          setGiven({
            riderId,
            horse: { id: horse.id, name: horse.name || undefined },
            at: Date.now(),
          });
        },
      }
    );
  };

  // For a player who came from a horse's page. The news stays until a list read after it says
  // the horse is with someone else; a read that failed says nothing.
  const givenHolds = (riderId: number) =>
    viewedHorseId !== undefined &&
    given?.riderId === riderId &&
    (assignmentsReadAt <= given.at ||
      getRiderAssignments(riderId).some((a) => a.horseId === given.horse.id));

  // Owner ruling q173: success is the page changing (the assignment or the rider
  // card leaves once the hook refetches); a failure shows beside the control that
  // failed, read from the mutation's own state. userMessageFor / actionMessageFor
  // keep the raw server body off the screen (§3).
  const handleUnassign = (assignmentId: number) => {
    unassignMutation.mutate(assignmentId);
  };

  const handleDismiss = (riderId: number) => {
    dismissMutation.mutate(riderId);
  };

  return (
    <div className="space-y-5" data-testid="my-riders-dashboard">
      {/* Slot Counter */}
      <div ref={slotsRef} tabIndex={-1} className="glass-panel flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-role-muted" />
          <span className="text-sm text-role-secondary">
            <span className="font-bold text-role-primary">{slotsUsed}</span> of{' '}
            <span className="font-bold text-role-primary" data-testid="rider-slot-cap">
              {riderSlotCap ?? '—'}
            </span>{' '}
            rider slots used
          </span>
        </div>
        <div className="flex gap-1">
          {Array.from({ length: riderSlotCap ?? 0 }).map((_, i) => (
            <div
              key={i}
              className={`w-2.5 h-2.5 rounded-full ${
                i < slotsUsed ? 'bg-[var(--alpha-gold-primary-70)]' : 'bg-white/10'
              }`}
            />
          ))}
        </div>
      </div>

      <ListReloadNotice
        testId="my-riders-load-error"
        message={readFailed ? "The newest list of your riders didn't load." : null}
        failure={ridersFailedAt + assignmentsFailedAt}
        onRetry={async () => {
          const answers = await Promise.all([refetchRiders(), refetchAssignments()]);
          return !answers.some((answer) => answer.isError);
        }}
        placeRef={slotsRef}
      />

      {/* Warnings */}
      {unassignedCount > 0 && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-amber-900/20 border border-amber-500/30 text-sm text-amber-300 animate-pulse">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <p>
            <strong>{unassignedCount}</strong> rider{unassignedCount > 1 ? 's' : ''} without
            assignments — horses can't enter competitions without a rider.
          </p>
        </div>
      )}

      {/* Rider Cards */}
      <div
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
        data-testid="rider-grid"
      >
        {finalRiders.map((rider) => {
          const assignments = getRiderAssignments(rider.id);
          const isExpanded = expandedRiderId === rider.id;

          return (
            <div
              key={rider.id}
              data-testid={`rider-card-${rider.id}`}
              aria-label={`Rider: ${rider.name}`}
              className="glass-panel"
            >
              {/* Rider Header */}
              <div className="mb-4">
                <div className="staff-card-head">
                  <div>
                    <h3 className="text-lg font-bold text-role-primary group-hover:text-[var(--gold-primary)] transition-colors">
                      {rider.firstName} {rider.lastName}
                    </h3>
                    {/* Owner ruling 2026-10-29 (q282): the star level is the only level
                        (the old skill word's "Unknown potential" line is gone). */}
                    <div className="returning-staff__identity">
                      <span className="text-xs text-role-muted">
                        <StaffLevelStars level={rider.starLevel} />
                      </span>
                    </div>
                  </div>
                  <RiderPersonalityBadge personality={rider.personality} />
                </div>
              </div>

              {/* Quick Stats */}
              <div className="grid grid-cols-2 gap-2 mb-4 text-center">
                <div className="p-2 rounded-lg bg-white/5">
                  <p className="text-sm font-bold text-role-primary">{rider.totalWins}</p>
                  <p className="text-[10px] text-role-muted">Wins</p>
                </div>
                <div className="p-2 rounded-lg bg-white/5">
                  <p className="text-sm font-bold text-role-primary">{rider.careerWeeks}w</p>
                  <p className="text-[10px] text-role-muted">Career</p>
                </div>
              </div>

              {/* Assignments */}
              <div className="mb-4">
                <h4 className="text-[10px] font-bold text-role-muted uppercase tracking-wider mb-2">
                  Assigned Horse{assignments.length !== 1 ? 's' : ''}
                </h4>
                {assignments.length === 0 ? (
                  <div className="py-3 text-center border-2 border-dashed border-white/10 rounded-lg">
                    <p className="text-xs text-role-muted italic">No horse assigned</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {assignments.map((a) => (
                      <div key={a.id}>
                        <RiderAssignmentCard
                          assignment={a}
                          onUnassign={handleUnassign}
                          isUnassigning={unassignMutation.isPending}
                        />
                        {unassignMutation.isError && unassignMutation.variables === a.id && (
                          <div className="mt-1">
                            <InlineError
                              message={`Could not unassign the rider. ${userMessageFor(unassignMutation.error).message}`}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <StaffAssignedNews
                words={
                  given && givenHolds(rider.id)
                    ? `Now rides ${given.horse.name ?? 'your horse'}.`
                    : null
                }
                backTo={backTo}
              />

              {/* Assign Button */}
              <Button
                type="button"
                size="sm"
                onClick={() => handleAssignClick(rider.id)}
                className="w-full mb-2"
                data-testid={`assign-button-${rider.id}`}
              >
                Assign to Horse
              </Button>

              {/* Dismiss (retire) rider — FR-RIDER-4 (Equoria-oey96.27). */}
              <RiderDismissControl
                riderId={rider.id}
                riderName={`${rider.firstName} ${rider.lastName}`}
                onDismiss={handleDismiss}
                isDismissing={dismissMutation.isPending}
                errorMessage={
                  dismissMutation.isError && dismissMutation.variables === rider.id
                    ? `Could not dismiss the rider. ${userMessageFor(dismissMutation.error).message}`
                    : null
                }
              />

              {/* Expand Career / Discovery */}
              <button
                type="button"
                onClick={() => {
                  if (isExpanded) {
                    setExpandedRiderId(null);
                  } else {
                    setExpandedRiderId(rider.id);
                    setExpandedSection('career');
                  }
                }}
                className="w-full text-left text-xs text-role-muted hover:text-role-secondary flex items-center justify-between py-1 transition-colors"
                aria-expanded={isExpanded}
                data-testid={`expand-toggle-${rider.id}`}
              >
                <span>Career & Discovery Details</span>
                {isExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {isExpanded && (
                <div className="mt-3 pt-3 border-t border-white/10">
                  {/* Section Tabs */}
                  <div className="flex gap-1 mb-4">
                    {(['career', 'discovery'] as const).map((section) => (
                      <button
                        key={section}
                        type="button"
                        onClick={() => setExpandedSection(section)}
                        className={`flex-1 py-1.5 text-xs rounded-lg font-medium transition-colors capitalize ${
                          expandedSection === section
                            ? 'bg-white/10 text-role-primary'
                            : 'text-role-muted hover:text-role-secondary'
                        }`}
                      >
                        {section}
                      </button>
                    ))}
                  </div>

                  {expandedSection === 'career' && (
                    <RiderCareerPanel
                      rider={{
                        id: rider.id,
                        name: `${rider.firstName} ${rider.lastName}`,
                        starLevel: rider.starLevel,
                        careerWeeks: rider.careerWeeks,
                        hiredDate: rider.hiredDate,
                        retired: rider.retired,
                        totalWins: rider.totalWins,
                        totalCompetitions: rider.totalCompetitions,
                        prestige: rider.prestige,
                      }}
                      assignmentCount={assignments.length}
                    />
                  )}

                  {expandedSection === 'discovery' && <RiderDiscoveryPanel riderId={rider.id} />}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* q173: a refused assign shows in the picker, in plain words. Call-site (not hook):
          useAssignRider's other consumer (RiderPickerModal) shows its own refusal. */}
      <HorsePickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        busy={assignMutation.isPending}
        horses={horsesQuery}
        isEmpty={horses.length === 0}
        refusal={
          assignMutation.isError
            ? `Could not assign the rider. ${actionMessageFor(assignMutation.error, assignStaffRefused, assignStaffRefusalCodes(assignMutation.error))}`
            : null
        }
      >
        {assignFor !== null && (
          <div className="horse-picker__list">
            {horses.map((horse) => (
              <Button
                key={horse.id}
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => handlePick(assignFor, horse)}
                disabled={assignMutation.isPending}
                className="horse-picker__choice"
              >
                <span className="horse-picker__horse">
                  <span className="horse-picker__name">{horse.name}</span>
                  <span className="horse-picker__detail">
                    {getBreedName(horse.breed)} · Age {horse.age}
                  </span>
                </span>
              </Button>
            ))}
          </div>
        )}
      </HorsePickerDialog>
    </div>
  );
};

export default MyRidersDashboard;
