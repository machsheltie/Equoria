/**
 * MyTrainersDashboard Component (Epic 13 — Story 13-2 / 13-5)
 *
 * Dashboard for managing all hired trainers and their horse assignments.
 * Displays:
 * - Slot usage ("2 of 4 trainer slots used")
 * - Trainer cards with personality, star level, assignment status
 * - Retirement warnings
 * - Expandable career panel (the discovery panel was retired by the owner's
 *   2026-10-29 ruling, q304)
 *
 * Data is wired to real API hooks:
 *   useUserTrainers(userId)       → /api/trainers/user/:id
 *   useTrainerAssignments()       → /api/trainers/assignments
 *   useDeleteTrainerAssignment()  → DELETE /api/trainers/assignments/:id
 *   useAssignTrainer()            → POST /api/trainers/assignments
 *
 * Mirrors MyRidersDashboard.tsx for the Trainer System.
 */

import React, { useRef, useState } from 'react';
import { GraduationCap, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { Link } from 'react-router';
import { SkeletonBase } from '@/components/ui/SkeletonCard';
import { ErrorState, InlineError } from '@/components/ui/state';
import TrainerPersonalityBadge from './TrainerPersonalityBadge';
import TrainerCareerPanel, { type TrainerCareerData } from './TrainerCareerPanel';
import TrainerAssignmentCard from './TrainerAssignmentCard';
import TrainerDismissControl from './TrainerDismissControl';
import TrainerHorseChoices from './TrainerHorseChoices';
import {
  useUserTrainers,
  useTrainerAssignments,
  useDeleteTrainerAssignment,
  useAssignTrainer,
  useDismissTrainer,
  useTrainerRosterLimit,
  type TrainerEntry,
  type TrainerAssignmentEntry,
} from '@/hooks/api/useTrainers';
import { useHorses } from '@/hooks/api/useHorses';
import { Button } from '@/components/ui/button';
import type { HorseToReturnTo } from '@/hooks/useCameFromHorse';
import HorsePickerDialog from '@/components/common/HorsePickerDialog';
import ListReloadNotice from '@/components/common/ListReloadNotice';
import StaffAssignedNews from '@/components/common/StaffAssignedNews';
import Currency from '@/components/ui/Currency';
// Equoria-8cnzr — single error-taxonomy mapping point. Turns a thrown transport
// error into user-safe copy so a raw server body message is never rendered (§3).
import { isTooOldToTrain, isTooYoungToTrain } from '@/lib/horseAgePolicy';
import { userMessageFor } from '@/lib/http/userMessage';
import {
  actionMessageFor,
  assignStaffRefusalCodes,
  assignStaffRefused,
  unassignTrainerRefused,
} from '@/lib/http/actionMessage';
import StaffLevelStars from '@/components/common/StaffLevelStars';
import { disciplineLabel } from '@/lib/utils/training-utils';

// ─── Constants ─────────────────────────────────────────────────────────────────

// ─── Component ────────────────────────────────────────────────────────────────

interface MyTrainersDashboardProps {
  // Auth user id is a UUID string (Equoria-ai6pw / j2a51), not a numeric DB int.
  // Forwarded into useUserTrainers → /api/trainers/user/:id.
  userId: string;
  /** The horse the player came from (?horseId=): first in the assign list. */
  viewedHorseId?: number;
  /** Opens the trainers for hire on this page, where the horse is still known. */
  onBrowseMarketplace?: () => void;
}

/** The horse just given to a trainer, and when. */
interface Given {
  trainerId: number;
  horse: HorseToReturnTo;
  at: number;
}

const MyTrainersDashboard: React.FC<MyTrainersDashboardProps> = ({
  userId,
  viewedHorseId,
  onBrowseMarketplace,
}) => {
  const [expandedTrainerId, setExpandedTrainerId] = useState<number | null>(null);
  // The trainer the horse picker is for: kept while the picker closes.
  const [assignFor, setAssignFor] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [given, setGiven] = useState<Given | null>(null);
  const slotsRef = useRef<HTMLDivElement>(null);

  // isError/error/refetch are destructured so the dashboard renders a real ERROR
  // state (below) instead of collapsing a failed fetch into the "No Trainers
  // Hired" empty (FRONTEND_ASYNC_STATE_DOCTRINE §1, Equoria-u96fm; mirrors
  // Equoria-mljz9).
  const {
    data: trainers,
    isLoading: trainersLoading,
    isError: trainersIsError,
    error: trainersError,
    errorUpdatedAt: trainersFailedAt,
    refetch: refetchTrainers,
  } = useUserTrainers(userId);
  const {
    data: assignments,
    isLoading: assignmentsLoading,
    isError: assignmentsIsError,
    error: assignmentsError,
    errorUpdatedAt: assignmentsFailedAt,
    dataUpdatedAt: assignmentsReadAt,
    refetch: refetchAssignments,
  } = useTrainerAssignments();
  // Owner ruling 2026-10-28 (q222): the trainer limit comes from the server, which
  // enforces it at hire. Unknown while loading or after a failed read: an em dash.
  const rosterLimit = useTrainerRosterLimit();
  const trainerSlotCap = rosterLimit.data?.rosterCap ?? null;
  const unassignMutation = useDeleteTrainerAssignment();
  const assignMutation = useAssignTrainer();
  const dismissMutation = useDismissTrainer();
  const horsesQuery = useHorses();
  // A trainer is no use to a horse too old (Equoria-tvpa2) or too young (Equoria-ole5g) to train.
  const horses = horsesQuery.data?.filter(
    (horse) => !isTooOldToTrain(horse.age) && !isTooYoungToTrain(horse.age)
  );

  const finalTrainers: TrainerEntry[] = trainers ?? [];
  const finalAssignments: TrainerAssignmentEntry[] = assignments ?? [];

  const readFailed = trainersIsError || assignmentsIsError;
  const hasCards = finalTrainers.length > 0 && assignments !== undefined;

  if (!userId || trainersLoading || assignmentsLoading) {
    return (
      <div className="space-y-3 p-4" aria-label="Loading trainers">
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

  // Error state — ERROR before EMPTY (FRONTEND_ASYNC_STATE_DOCTRINE §1,
  // Equoria-u96fm; mirrors Equoria-mljz9). A failed trainers/assignments fetch
  // defaults finalTrainers to [] and would otherwise fall through to the honest-
  // looking "No Trainers Hired" empty — a lie on a failed load. Combined (not
  // per-query) because a partial render on an assignments-only error would
  // fabricate wrong "0 assigned" counts / "N without assignments" warnings (§4)
  // — the honest error avoids the fabrication. Empty stays reachable only after
  // a successful trainers fetch (trainers is a defined array there). Retry
  // refetches both; copy comes from userMessageFor so no raw server body leaks (§3).
  // Only for lists never read: a failed reload of saved ones keeps the cards and an open picker,
  // with its refusal, and says so above them (Equoria-hxt2t). A saved list of nobody has no
  // cards to keep, and "none hired" may be old: that is this error too.
  if (readFailed && !hasCards) {
    const { message, retryable } = userMessageFor(trainersError ?? assignmentsError);
    return (
      <ErrorState
        title="Couldn't load your trainers"
        message={message}
        retry={
          retryable
            ? {
                label: 'Try Again',
                onClick: () => {
                  void refetchTrainers();
                  void refetchAssignments();
                },
              }
            : undefined
        }
      />
    );
  }

  if (finalTrainers.length === 0) {
    return (
      <div
        className="flex flex-col items-center justify-center min-h-64 p-8 text-center"
        data-testid="no-trainers-state"
      >
        <GraduationCap
          className="w-14 h-14 mb-4 opacity-30"
          style={{ color: 'var(--celestial-primary)' }}
        />
        <h2 className="text-lg font-semibold mb-2" style={{ color: 'var(--text-primary)' }}>
          No Trainers Hired
        </h2>
        <p className="text-sm mb-4 max-w-sm" style={{ color: 'var(--text-muted)' }}>
          Every horse needs a trainer before it can train. Hiring one is free.
        </p>
        <Button type="button" onClick={onBrowseMarketplace}>
          Browse Trainer Marketplace
        </Button>
      </div>
    );
  }

  const getTrainerAssignments = (trainerId: number) =>
    finalAssignments.filter((a) => a.trainerId === trainerId && a.isActive);

  const unassignedCount = finalTrainers.filter(
    (t) => getTrainerAssignments(t.id).length === 0
  ).length;
  const slotsUsed = finalTrainers.length;

  const handleUnassign = (assignmentId: number) => {
    unassignMutation.mutate(assignmentId);
  };

  // Equoria-oey96.71: success is the card leaving the roster (the hook refetches);
  // a failure shows at the card it happened on, never as a toast.
  const handleDismiss = (trainerId: number) => {
    dismissMutation.mutate(trainerId);
  };

  const handleAssignClick = (trainerId: number) => {
    // A refusal from an earlier picker visit must not greet the next one.
    assignMutation.reset();
    setGiven(null);
    setAssignFor(trainerId);
    setPickerOpen(true);
  };

  const handlePick = (trainerId: number, horseId: number) => {
    const name = horses?.find((horse) => horse.id === horseId)?.name || undefined;
    assignMutation.mutate(
      { trainerId, horseId },
      {
        onSuccess: () => {
          setPickerOpen(false);
          setGiven({ trainerId, horse: { id: horseId, name }, at: Date.now() });
        },
      }
    );
  };

  // For a player who came from a horse's page. The news stays until a list read after it says
  // the horse is with someone else; a read that failed says nothing.
  const givenHolds = (trainerId: number) =>
    viewedHorseId !== undefined &&
    given?.trainerId === trainerId &&
    (assignmentsReadAt <= given.at ||
      getTrainerAssignments(trainerId).some((a) => a.horseId === given.horse.id));

  return (
    <div className="space-y-5" data-testid="my-trainers-dashboard">
      {/* Slot Counter */}
      <div ref={slotsRef} tabIndex={-1} className="glass-panel flex items-center justify-between">
        <div className="flex items-center gap-2">
          <GraduationCap className="w-4 h-4 text-role-muted" />
          <span className="text-sm text-role-secondary">
            <span className="font-bold text-role-primary">{slotsUsed}</span> of{' '}
            <span className="font-bold text-role-primary" data-testid="trainer-slot-cap">
              {trainerSlotCap ?? '—'}
            </span>{' '}
            trainer slots used
          </span>
        </div>
        <div className="flex gap-1">
          {Array.from({ length: trainerSlotCap ?? 0 }).map((_, i) => (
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
        testId="my-trainers-load-error"
        message={readFailed ? "The newest list of your trainers didn't load." : null}
        failure={trainersFailedAt + assignmentsFailedAt}
        onRetry={async () => {
          const answers = await Promise.all([refetchTrainers(), refetchAssignments()]);
          return !answers.some((answer) => answer.isError);
        }}
        placeRef={slotsRef}
      />

      {/* Warnings */}
      {unassignedCount > 0 && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-amber-900/20 border border-amber-500/30 text-sm text-amber-300">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <p>
            <strong>{unassignedCount}</strong> trainer{unassignedCount > 1 ? 's' : ''} without
            assignments — assign them to horses to begin training sessions.
          </p>
        </div>
      )}

      {/* Trainer Cards */}
      <div
        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
        data-testid="trainer-grid"
      >
        {finalTrainers.map((trainer) => {
          const trainerAssignments = getTrainerAssignments(trainer.id);
          const isExpanded = expandedTrainerId === trainer.id;

          const careerData: TrainerCareerData = {
            id: trainer.id,
            name: trainer.name ?? `${trainer.firstName} ${trainer.lastName}`,
            starLevel: trainer.starLevel,
            careerWeeks: trainer.careerWeeks,
            hiredDate: new Date().toISOString(),
            retired: trainer.retired,
            totalSessions: 0,
            totalHorses: trainerAssignments.length,
          };

          return (
            <div
              key={trainer.id}
              data-testid={`trainer-card-${trainer.id}`}
              aria-label={`Trainer: ${trainer.firstName} ${trainer.lastName}`}
              className="glass-panel"
            >
              {/* Trainer Header */}
              <div className="mb-4">
                <div className="staff-card-head">
                  <div>
                    <h3 className="text-lg font-bold text-role-primary">
                      <Link
                        to={`/trainers/${trainer.id}${viewedHorseId ? `?horseId=${viewedHorseId}` : ''}`}
                        className="hover:underline"
                        data-testid={`trainer-link-${trainer.id}`}
                      >
                        {trainer.firstName} {trainer.lastName}
                      </Link>
                    </h3>
                    <div className="returning-staff__identity">
                      <span className="text-xs text-role-muted">
                        <StaffLevelStars level={trainer.starLevel} />
                      </span>
                    </div>
                  </div>
                  <TrainerPersonalityBadge personality={trainer.personality} />
                </div>
              </div>

              {/* Quick Stats */}
              <div className="grid grid-cols-2 gap-2 mb-4 text-center">
                <div className="p-2 rounded-lg bg-white/5">
                  <p className="text-sm font-bold text-role-primary">{trainerAssignments.length}</p>
                  <p className="text-[10px] text-role-muted">Assigned</p>
                </div>
                <div className="p-2 rounded-lg bg-white/5">
                  <p className="text-sm font-bold text-role-primary">{trainer.careerWeeks}w</p>
                  <p className="text-[10px] text-role-muted">Career</p>
                </div>
              </div>

              {/* Equoria-r8a6h: the trainer's speciality and the one fee a session costs. */}
              <dl className="grid grid-cols-2 gap-2 mb-4 text-xs">
                <div>
                  <dt className="text-[10px] text-role-muted uppercase tracking-wider">
                    Specialty
                  </dt>
                  <dd className="text-role-primary">
                    {trainer.starLevel === 'expert' && (trainer.speciality ?? '').trim().length > 0
                      ? disciplineLabel(trainer.speciality ?? '')
                      : 'Not shown'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-role-muted uppercase tracking-wider">
                    Per session
                  </dt>
                  <dd
                    className="text-role-primary"
                    data-testid={`trainer-session-fee-${trainer.id}`}
                  >
                    <Currency amount={trainer.sessionRate} />
                  </dd>
                </div>
              </dl>

              {/* Assignments */}
              <div className="mb-4">
                <h4 className="text-[10px] font-bold text-role-muted uppercase tracking-wider mb-2">
                  {/* Past four the list scrolls, so the heading says how many. */}
                  {trainerAssignments.length > 4 ? `${trainerAssignments.length} ` : ''}
                  Assigned Horse{trainerAssignments.length !== 1 ? 's' : ''}
                </h4>
                {trainerAssignments.length === 0 ? (
                  <div className="py-3 text-center border-2 border-dashed border-white/10 rounded-lg">
                    <p className="text-xs text-role-muted italic">No horse assigned</p>
                  </div>
                ) : (
                  <div className="trainer-horses">
                    {trainerAssignments.map((a) => (
                      <div key={a.id}>
                        <TrainerAssignmentCard
                          assignment={a}
                          onUnassign={handleUnassign}
                          isUnassigning={unassignMutation.isPending}
                        />
                        {/* q173: a failed unassign shows beside the assignment it was for. */}
                        {unassignMutation.isError && unassignMutation.variables === a.id && (
                          <div className="mt-1">
                            <InlineError
                              message={`Could not unassign the trainer. ${actionMessageFor(unassignMutation.error, unassignTrainerRefused)}`}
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
                  given && givenHolds(trainer.id)
                    ? `Now trains ${given.horse.name ?? 'your horse'}.`
                    : null
                }
                backTo={given?.horse}
              />

              {/* Assign Button */}
              <Button
                type="button"
                size="sm"
                onClick={() => handleAssignClick(trainer.id)}
                className="w-full mb-3"
                data-testid={`assign-button-${trainer.id}`}
              >
                Assign Trainer
              </Button>

              {/* Dismiss (retire) trainer: Equoria-oey96.71. */}
              <TrainerDismissControl
                trainerId={trainer.id}
                trainerName={`${trainer.firstName} ${trainer.lastName}`}
                onDismiss={handleDismiss}
                isDismissing={dismissMutation.isPending}
                errorMessage={
                  dismissMutation.isError && dismissMutation.variables === trainer.id
                    ? userMessageFor(dismissMutation.error).message
                    : null
                }
              />

              {/* Expand Career */}
              <button
                type="button"
                onClick={() => {
                  if (isExpanded) {
                    setExpandedTrainerId(null);
                  } else {
                    setExpandedTrainerId(trainer.id);
                  }
                }}
                className="w-full text-left text-xs text-role-muted hover:text-role-secondary flex items-center justify-between py-1 transition-colors"
                aria-expanded={isExpanded}
                data-testid={`expand-toggle-${trainer.id}`}
              >
                <span>Career Details</span>
                {isExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {isExpanded && (
                <div className="mt-3 pt-3 border-t border-white/10">
                  <TrainerCareerPanel
                    trainer={careerData}
                    assignmentCount={trainerAssignments.length}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <HorsePickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        busy={assignMutation.isPending}
        horses={horsesQuery}
        isEmpty={(horses ?? []).length === 0}
        refusal={
          assignMutation.isError
            ? `Could not assign the trainer. ${actionMessageFor(assignMutation.error, assignStaffRefused, assignStaffRefusalCodes(assignMutation.error))}`
            : null
        }
      >
        {assignFor !== null && (
          <div className="trainer-horse-choices">
            <TrainerHorseChoices
              trainerId={assignFor}
              horses={horses ?? []}
              assignments={finalAssignments}
              viewedHorseId={viewedHorseId}
              disabled={assignMutation.isPending}
              onPick={(horseId) => handlePick(assignFor, horseId)}
            />
          </div>
        )}
      </HorsePickerDialog>
    </div>
  );
};

export default MyTrainersDashboard;
