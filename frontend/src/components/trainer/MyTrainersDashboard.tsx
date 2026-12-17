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

import React, { useState } from 'react';
import { getBreedName } from '@/lib/utils';
import { GraduationCap, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { Link } from 'react-router';
import { SkeletonBase } from '@/components/ui/SkeletonCard';
import { ErrorState, InlineError } from '@/components/ui/state';
import TrainerPersonalityBadge from './TrainerPersonalityBadge';
import TrainerCareerPanel, { type TrainerCareerData } from './TrainerCareerPanel';
import TrainerAssignmentCard from './TrainerAssignmentCard';
import TrainerDismissControl from './TrainerDismissControl';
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
import { useBackClosesDialog } from '@/hooks/useBackClosesDialog';
import Currency from '@/components/ui/Currency';
// Equoria-8cnzr — single error-taxonomy mapping point. Turns a thrown transport
// error into user-safe copy so a raw server body message is never rendered (§3).
import { userMessageFor } from '@/lib/http/userMessage';
import { actionMessageFor, assignStaffRefusalCodes } from '@/lib/http/actionMessage';
import StaffLevelStars from '@/components/common/StaffLevelStars';
import { disciplineLabel } from '@/lib/utils/training-utils';

// ─── Constants ─────────────────────────────────────────────────────────────────

// Owner ruling 2026-12-03 #1 (Equoria-2yb2b.2): the star level is a trainer's only level.
// Each level keeps the line its retired skill tier showed (novice tier: Rookie and Novice;
// developing tier: Intermediate and Advanced; expert tier: Expert).
const starLevelVisibility: Record<string, string> = {
  rookie: 'Unknown potential',
  novice: 'Unknown potential',
  intermediate: 'Partial reveal',
  advanced: 'Partial reveal',
  expert: 'Full reveal',
};

// ─── Component ────────────────────────────────────────────────────────────────

interface MyTrainersDashboardProps {
  // Auth user id is a UUID string (Equoria-ai6pw / j2a51), not a numeric DB int.
  // Forwarded into useUserTrainers → /api/trainers/user/:id.
  userId: string;
}

const MyTrainersDashboard: React.FC<MyTrainersDashboardProps> = ({ userId }) => {
  const [expandedTrainerId, setExpandedTrainerId] = useState<number | null>(null);
  const [selectedTrainerIdForAssign, setSelectedTrainerIdForAssign] = useState<number | null>(null);
  // Back closes the picker before leaving the page (Equoria-j37s6).
  useBackClosesDialog(selectedTrainerIdForAssign !== null, () =>
    setSelectedTrainerIdForAssign(null)
  );

  // isError/error/refetch are destructured so the dashboard renders a real ERROR
  // state (below) instead of collapsing a failed fetch into the "No Trainers
  // Hired" empty (FRONTEND_ASYNC_STATE_DOCTRINE §1, Equoria-u96fm; mirrors
  // Equoria-mljz9).
  const {
    data: trainers,
    isLoading: trainersLoading,
    isError: trainersIsError,
    error: trainersError,
    refetch: refetchTrainers,
  } = useUserTrainers(userId);
  const {
    data: assignments,
    isLoading: assignmentsLoading,
    isError: assignmentsIsError,
    error: assignmentsError,
    refetch: refetchAssignments,
  } = useTrainerAssignments();
  // Owner ruling 2026-10-28 (q222): the trainer limit comes from the server, which
  // enforces it at hire. Unknown while loading or after a failed read: an em dash.
  const rosterLimit = useTrainerRosterLimit();
  const trainerSlotCap = rosterLimit.data?.rosterCap ?? null;
  const unassignMutation = useDeleteTrainerAssignment();
  const assignMutation = useAssignTrainer();
  const dismissMutation = useDismissTrainer();
  const {
    data: horses,
    isLoading: horsesLoading,
    isError: horsesError,
    error: horsesErrorObj,
    refetch: refetchHorses,
  } = useHorses();

  const finalTrainers: TrainerEntry[] = trainers ?? [];
  const finalAssignments: TrainerAssignmentEntry[] = assignments ?? [];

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
  if (trainersIsError || assignmentsIsError) {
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
          Hire a specialist trainer to accelerate your horses' progress in their chosen discipline.
        </p>
        <Button asChild>
          <Link to="/trainers">Browse Trainer Marketplace</Link>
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
    setSelectedTrainerIdForAssign(trainerId);
  };

  return (
    <div className="space-y-5" data-testid="my-trainers-dashboard">
      {/* Slot Counter */}
      <div className="glass-panel flex items-center justify-between">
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
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-lg font-bold text-role-primary">
                      <Link
                        to={`/trainers/${trainer.id}`}
                        className="hover:underline"
                        data-testid={`trainer-link-${trainer.id}`}
                      >
                        {trainer.firstName} {trainer.lastName}
                      </Link>
                    </h3>
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="text-xs text-role-muted">
                        <StaffLevelStars level={trainer.starLevel} />
                      </span>
                      <span className="text-role-disabled text-xs">·</span>
                      <span className="text-xs text-role-muted">
                        {starLevelVisibility[trainer.starLevel]}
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
                      : 'Not yet known'}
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
                  Assigned Horse{trainerAssignments.length !== 1 ? 's' : ''}
                </h4>
                {trainerAssignments.length === 0 ? (
                  <div className="py-3 text-center border-2 border-dashed border-white/10 rounded-lg">
                    <p className="text-xs text-role-muted italic">No horse assigned</p>
                  </div>
                ) : (
                  <div className="space-y-2">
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
                              message={`Could not unassign the trainer. ${userMessageFor(unassignMutation.error).message}`}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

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

      {/* Horse Picker Modal */}
      {selectedTrainerIdForAssign !== null && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-[var(--z-modal)] animate-in fade-in duration-200"
          onClick={() => setSelectedTrainerIdForAssign(null)}
          data-testid="horse-picker-modal"
        >
          <div
            className="glass-panel-heavy rounded-xl shadow-2xl max-w-sm w-full p-6 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-role-primary mb-4">Select a Horse to Assign</h3>
            {horsesLoading && (
              <p className="text-sm text-role-muted text-center py-4">Loading horses…</p>
            )}
            {/* ERROR before EMPTY (§1): a failed fetch must not claim the player has no horses. */}
            {horsesError && (
              <div className="flex flex-col items-center gap-3 py-4">
                <InlineError message={userMessageFor(horsesErrorObj).message} />
                <Button type="button" variant="secondary" size="sm" onClick={() => refetchHorses()}>
                  Try Again
                </Button>
              </div>
            )}
            {!horsesLoading && !horsesError && (!horses || horses.length === 0) && (
              <p className="text-sm text-role-muted text-center py-4">No horses available.</p>
            )}
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {horses?.map((horse) => (
                <Button
                  key={horse.id}
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    assignMutation.mutate(
                      { trainerId: selectedTrainerIdForAssign, horseId: horse.id },
                      { onSuccess: () => setSelectedTrainerIdForAssign(null) }
                    );
                  }}
                  disabled={assignMutation.isPending}
                  className="w-full justify-start text-left h-auto py-3"
                >
                  <span className="flex flex-col items-start">
                    <span className="font-bold">{horse.name}</span>
                    <span className="text-xs opacity-60">
                      {getBreedName(horse.breed)} · Age {horse.age}
                    </span>
                  </span>
                </Button>
              ))}
            </div>
            {/* q173: a refused assign shows here, beside the horse list, in plain words. */}
            {assignMutation.isError && (
              <div className="mt-3">
                <InlineError
                  message={`Could not assign the trainer. ${actionMessageFor(assignMutation.error, {}, assignStaffRefusalCodes)}`}
                />
              </div>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setSelectedTrainerIdForAssign(null)}
              className="mt-4 w-full"
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default MyTrainersDashboard;
