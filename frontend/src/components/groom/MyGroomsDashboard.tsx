/**
 * MyGroomsDashboard Component
 *
 * Dashboard for managing all hired grooms and their assignments.
 * Displays groom details, current assignments, bond scores, and salary costs.
 * Integrates with AssignGroomModal for new assignments.
 *
 * Design-system migration (Equoria-o5hub, world-services family): Surface
 * for panels/cards, form Select for filters (replaces celestial-input),
 * Currency for all money amounts (no USD formatting), canonical Skeleton /
 * EmptyState, semantic role tokens. Dialogs were already GameDialog.
 */

import React, { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { formatDate } from '@/lib/formatDate';
import { userMessageFor } from '@/lib/http/userMessage';
import { Users, AlertCircle, Heart, Trash2, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { WholeNameSelect } from '@/components/ui/form';
import { Surface } from '@/components/ui/Surface';
import '@/styles/myGrooms.css';
import Currency from '@/components/ui/Currency';
import EmptyState from '@/components/ui/EmptyState';
import {
  GameDialog,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
  GameDialogDescription,
  GameDialogBody,
  GameDialogFooter,
} from '@/components/ui/game/GameDialog';
import AssignGroomModal from './AssignGroomModal';
import { SkeletonBase, ErrorState, InlineError } from '@/components/ui/state';
import GroomReleaseButton from './GroomReleaseButton';
import GroomPersonalityBadge from './GroomPersonalityBadge';
import GroomPersonalityDisplay from './GroomPersonalityDisplay';
import GroomDetailPanel from './GroomDetailPanel';
import {
  useUserGrooms,
  useGroomAssignments,
  useGroomSalaries,
  useDeleteAssignment,
} from '../../hooks/api/useGrooms';
import { useHorses } from '../../hooks/api/useHorses';
import type { Groom, GroomAssignment, SalarySummary } from '@/lib/api-client';
// The roster arithmetic — who is caring for what, what that costs this week (each
// groom's star level price, q228), and the card order. Pure functions, no composition change.
import {
  defaultMaxHorsesPerGroom,
  activeAssignmentsFor,
  ageLabel,
  feeForGroom as feeForGroomIn,
  filterAndSortGrooms,
  groomSortOptions,
  groomStarLevelOptions,
} from './myGroomsRoster';
import StaffLevelStars from '@/components/common/StaffLevelStars';

interface MyGroomsDashboardProps {
  userId: string | number;
  groomsData?: Groom[];
  assignmentsData?: GroomAssignment[];
  salaryCostsData?: SalarySummary;
  onBrowseMarketplace?: () => void;
}

const MyGroomsDashboard: React.FC<MyGroomsDashboardProps> = ({
  userId,
  groomsData,
  assignmentsData,
  salaryCostsData,
  onBrowseMarketplace,
}) => {
  const [selectedHorseId, setSelectedHorseId] = useState<number | null>(null);
  const [selectedHorseName, setSelectedHorseName] = useState<string>('');
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [isHorsePickerOpen, setIsHorsePickerOpen] = useState(false);
  const { data: userHorses = [], isLoading: horsesLoading } = useHorses();
  const [starLevelFilter, setStarLevelFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('name');
  const [expandedPersonalityId, setExpandedPersonalityId] = useState<number | null>(null);
  // Equoria-cbkw — which groom's metrics + assignment-history panel is open.
  const [expandedDetailId, setExpandedDetailId] = useState<number | null>(null);

  // Fetch grooms. isError/refetch are destructured so the Manage tab renders a
  // real ERROR state (below) instead of collapsing a failed fetch into the
  // "No Grooms Hired" empty (FRONTEND_ASYNC_STATE_DOCTRINE §1, Equoria-mljz9).
  const {
    data: groomsResponse,
    isLoading: groomsLoading,
    isLoadingError: groomsIsError,
    error: groomsError,
    refetch: refetchGrooms,
  } = useUserGrooms(userId);

  // Fetch assignments data using centralized hook
  const {
    data: assignmentsResponse,
    isLoading: assignmentsLoading,
    isLoadingError: assignmentsIsError,
    error: assignmentsError,
    refetch: refetchAssignments,
  } = useGroomAssignments();

  // Fetch salary costs data using centralized hook
  const {
    data: salaryCostsResponse,
    isLoading: salaryCostsLoading,
    isLoadingError: salaryIsError,
    error: salaryError,
    refetch: refetchSalaries,
  } = useGroomSalaries();

  // Unassign mutation using centralized hook
  const unassignMutation = useDeleteAssignment();
  // Whose card the last Unassign was pressed on: the row itself may be gone once the lists
  // are read again (Equoria-oiwo1).
  const [unassignedFromGroomId, setUnassignedFromGroomId] = useState<number | null>(null);
  // The keyboard was on the row that left: it goes to the reason left in its place.
  const holdKeyboard = useCallback((reason: HTMLDivElement | null) => {
    if (reason && document.activeElement === document.body) reason.focus();
  }, []);

  // Equoria-j2a51: getUserGrooms/getAssignments now return real arrays (the
  // envelope is extracted in grooms.ts); default to [] defensively.
  const groomsFromAPI = groomsResponse ?? [];
  const assignmentsFromAPI = assignmentsResponse ?? [];
  const salaryCostsFromAPI = salaryCostsResponse; // already unwrapped to SalarySummary

  const finalGrooms = groomsData || groomsFromAPI;
  const finalAssignments = assignmentsData || assignmentsFromAPI;
  const finalSalaryCosts = salaryCostsData ||
    salaryCostsFromAPI || {
      totalWeeklyCost: 0,
      groomCount: 0,
      maxHorsesPerGroom: defaultMaxHorsesPerGroom,
      breakdown: [],
    };

  const feeForGroom = (groomId: number): number | null => feeForGroomIn(finalSalaryCosts, groomId);
  const maxHorses = finalSalaryCosts.maxHorsesPerGroom || defaultMaxHorsesPerGroom;
  const horsesInCare = finalSalaryCosts.breakdown.reduce(
    (total, entry) => total + entry.assignedHorses,
    0
  );

  // Loading state — skeleton rows
  if (!groomsData && (groomsLoading || assignmentsLoading || salaryCostsLoading)) {
    return (
      <div className="space-y-3 p-4" aria-label="Loading grooms">
        {[...Array(3)].map((_, i) => (
          <Surface variant="subtle" key={i} className="p-4 space-y-3">
            <div className="flex items-center gap-3">
              <SkeletonBase className="w-10 h-10 flex-shrink-0" rounded="full" />
              <div className="flex-1 space-y-2">
                <SkeletonBase className="h-4 w-1/3" rounded="full" />
                <SkeletonBase className="h-3 w-1/4" rounded="full" />
              </div>
              <SkeletonBase className="h-6 w-16" rounded="full" />
            </div>
            <SkeletonBase className="h-2 w-full" rounded="full" />
          </Surface>
        ))}
      </div>
    );
  }

  // A read that fails after the lists have shown keeps them, and what they were saying about a
  // press: only a first load that fails is this state (Equoria-oiwo1).
  // Error state — ERROR before EMPTY (FRONTEND_ASYNC_STATE_DOCTRINE §1,
  // Equoria-mljz9). A failed grooms/assignments/salaries fetch defaults
  // finalGrooms to [] and would otherwise fall through to the "No Grooms Hired"
  // empty — a lie on a failed load. Self-fetch path only (gated on !groomsData,
  // like the loading gate): a props-injecting parent owns the states. Retry
  // refetches all three; copy comes from userMessageFor so no raw body leaks (§3).
  if (!groomsData && (groomsIsError || assignmentsIsError || salaryIsError)) {
    const { message, retryable } = userMessageFor(groomsError ?? assignmentsError ?? salaryError);
    return (
      <ErrorState
        title="Couldn't load your grooms"
        message={message}
        retry={
          retryable
            ? {
                label: 'Try Again',
                onClick: () => {
                  void refetchGrooms();
                  void refetchAssignments();
                  void refetchSalaries();
                },
              }
            : undefined
        }
      />
    );
  }

  // Empty state — with CTA to grooms marketplace
  if (finalGrooms.length === 0) {
    return (
      <EmptyState
        variant="first-use"
        icon={<Users className="w-8 h-8" aria-hidden="true" />}
        title="No Grooms Hired"
        description="Hire a groom to help care for your foals and improve their development."
        primaryAction={
          onBrowseMarketplace
            ? { label: 'Browse Groom Marketplace', onClick: onBrowseMarketplace }
            : undefined
        }
      />
    );
  }

  // Get assignments for a specific groom
  const getGroomAssignments = (groomId: number): GroomAssignment[] =>
    activeAssignmentsFor(finalAssignments, groomId);

  // Calculate unassigned grooms count
  const unassignedGroomsCount = finalGrooms.filter((groom) => {
    const groomAssignments = getGroomAssignments(groom.id);
    return groomAssignments.length === 0;
  }).length;

  // Handle assign button click — open horse picker first so the real horse id is chosen.
  const handleAssignClick = (_groomId: number) => {
    setSelectedHorseId(null);
    setSelectedHorseName('');
    setIsHorsePickerOpen(true);
  };

  // Horse picker callback — sets the real horseId, closes picker, opens assign modal.
  const handleHorsePicked = (horse: { id: number; name: string }) => {
    setSelectedHorseId(horse.id);
    setSelectedHorseName(horse.name);
    setIsHorsePickerOpen(false);
    setIsAssignModalOpen(true);
  };

  // One click unassigns: no confirm dialog (owner ruling 2026-10-26, no confirm
  // pages; Equoria-wmjc0).
  const handleUnassignClick = (assignmentId: number, groomId: number) => {
    setUnassignedFromGroomId(groomId);
    unassignMutation.mutate(assignmentId);
  };

  // Handle assignment complete
  const handleAssignmentComplete = () => {
    setIsAssignModalOpen(false);
    setSelectedHorseId(null);
    setSelectedHorseName('');
  };

  // Filter and sort grooms
  const filteredAndSortedGrooms = filterAndSortGrooms(finalGrooms, {
    assignments: finalAssignments,
    salary: finalSalaryCosts,
    starLevelFilter,
    sortBy,
    maxHorses,
  });

  return (
    <div className="my-grooms py-6">
      {/* Header */}
      <div className="mb-8">
        <h2 className="type-section-heading text-[var(--gold-primary)] mb-6">My Grooms</h2>

        {/* Salary Summary */}
        <div className="my-grooms__summary grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <Surface variant="panel" className="p-6">
            <div className="my-grooms__summary-row flex items-center justify-between">
              <div>
                <p className="type-label text-[var(--text-secondary)] mb-1">Weekly Cost</p>
                <Currency
                  amount={finalSalaryCosts.totalWeeklyCost}
                  variant="balance"
                  className="text-2xl"
                />
              </div>
              <div className="p-3 rounded-full bg-[var(--role-info-bg)] border border-[var(--role-info-border)]">
                <Wallet className="w-8 h-8 text-[var(--role-info-text)]" aria-hidden="true" />
              </div>
            </div>
          </Surface>

          <Surface variant="panel" className="p-6">
            <div className="my-grooms__summary-row flex items-center justify-between">
              <div>
                {/* Equoria-95yrv: what the weekly cost is made of. This tile read
                    "Monthly Cost" from a field the API has never sent. */}
                <p className="type-label text-[var(--text-secondary)] mb-1">Horses in Care</p>
                <p className="text-2xl font-semibold text-[var(--text-primary)]">{horsesInCare}</p>
              </div>
              <div className="p-3 rounded-full bg-[var(--role-success-bg)] border border-[var(--role-success-border)]">
                <Heart className="w-8 h-8 text-[var(--role-success-text)]" aria-hidden="true" />
              </div>
            </div>
          </Surface>

          <Surface variant="panel" className="p-6">
            <div className="my-grooms__summary-row flex items-center justify-between">
              <div>
                <p className="type-label text-[var(--text-secondary)] mb-1">Total Grooms</p>
                <p className="text-2xl font-semibold text-[var(--text-primary)]">
                  {finalGrooms.length}
                </p>
              </div>
              <div className="p-3 rounded-full bg-[var(--badge-rare-bg)] border border-[var(--status-rare)]">
                <Users className="w-8 h-8 text-[var(--status-rare)]" aria-hidden="true" />
              </div>
            </div>
          </Surface>
        </div>

        {/* Unassigned Grooms Warning */}
        {unassignedGroomsCount > 0 && (
          <div className="my-grooms__warning border-l-4 p-4 mb-8 rounded-r-[var(--radius-md)] bg-[var(--role-warning-bg)] border-l-[var(--role-warning-text)]">
            <div className="flex items-center">
              <AlertCircle
                className="w-6 h-6 text-[var(--role-warning-text)] mr-3 flex-shrink-0"
                aria-hidden="true"
              />
              <p className="text-[var(--text-primary)]">
                <span className="font-bold text-[var(--role-warning-text)]">
                  {unassignedGroomsCount} groom{unassignedGroomsCount > 1 ? 's' : ''}
                </span>{' '}
                with no assignments — consider assigning them to horses or releasing them to save
                money.
              </p>
            </div>
          </div>
        )}

        {/* Filters and Sort */}
        <Surface variant="subtle" className="my-grooms__filters flex flex-wrap gap-6 mb-8 p-4">
          <div className="my-grooms__filter">
            <label
              htmlFor="groom-star-filter"
              className="type-label block text-[var(--text-secondary)] mb-2"
            >
              Filter by Level
            </label>
            <WholeNameSelect
              id="groom-star-filter"
              value={starLevelFilter}
              onChange={(e) => setStarLevelFilter(e.target.value)}
              options={groomStarLevelOptions}
            />
          </div>

          <div className="my-grooms__filter">
            <label htmlFor="sort-by" className="type-label block text-[var(--text-secondary)] mb-2">
              Sort By
            </label>
            <WholeNameSelect
              id="sort-by"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              options={groomSortOptions}
            />
          </div>
        </Surface>
      </div>

      {/* Groom Grid */}
      <div
        className="my-grooms__grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8"
        data-testid="groom-grid"
      >
        {filteredAndSortedGrooms.map((groom) => {
          const groomAssignments = getGroomAssignments(groom.id);
          const maxAssignments = maxHorses;
          const weeklyFee = feeForGroom(groom.id);
          const availableSlots = maxAssignments - groomAssignments.length;
          const isFullyAssigned = availableSlots === 0;
          const unassignFailedRowGone =
            unassignMutation.isError &&
            unassignedFromGroomId === groom.id &&
            !groomAssignments.some((a) => a.id === unassignMutation.variables);

          return (
            <Surface
              variant="panel"
              key={groom.id}
              data-testid={`groom-card-${groom.id}`}
              aria-label={`Groom: ${groom.name}`}
              // Static card — no hover lift/glow (D-05, Equoria-o5hub.26)
              className="my-grooms__card p-6"
            >
              {/* Groom Header */}
              <div className="mb-6">
                <h3 className="type-card-title text-2xl" data-testid="groom-name">
                  {groom.name}
                </h3>
                <div className="my-grooms__badges flex items-center gap-2 mt-3">
                  <span className="px-3 py-1 text-xs font-bold uppercase tracking-tighter rounded-[var(--radius-sm)] bg-[var(--role-neutral-bg)] text-[var(--role-neutral-text)] border border-[var(--role-neutral-border)]">
                    <StaffLevelStars level={groom.starLevel} />
                  </span>
                  {/* Equoria-fby1t: "Show a groom's age always" — with the other facts
                      a player knows about who this groom IS, in the same chip. */}
                  <span className="px-3 py-1 text-xs font-bold uppercase tracking-tighter rounded-[var(--radius-sm)] bg-[var(--role-neutral-bg)] text-[var(--role-neutral-text)] border border-[var(--role-neutral-border)]">
                    {ageLabel(groom.ageYears)}
                  </span>
                </div>
              </div>

              {/* Groom Details */}
              <Surface variant="subtle" className="my-grooms__details space-y-3 mb-6 p-4">
                <div className="flex justify-between items-center">
                  <span className="type-label text-xs text-[var(--text-secondary)]">
                    Experience
                  </span>
                  <span className="text-[var(--text-primary)] font-bold">
                    {`${groom.experience} ${groom.experience === 1 ? 'year' : 'years'}`}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="type-label text-xs text-[var(--text-secondary)]">
                    Personality
                  </span>
                  <GroomPersonalityBadge personality={groom.personality} />
                </div>
                <div className="flex justify-between items-center">
                  <span className="type-label text-xs text-[var(--text-secondary)]">
                    Weekly fee
                  </span>
                  {/* q228: the groom's star level price each week, however many
                      horses. An em dash while the summary loads — never a zero. */}
                  <span className="font-bold inline-flex items-center gap-1">
                    {weeklyFee === null ? (
                      <span aria-label="Weekly fee unknown">—</span>
                    ) : (
                      <Currency amount={weeklyFee} />
                    )}
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between items-center text-xs type-label text-[var(--text-secondary)]">
                    <span>Horses</span>
                    <span>
                      {groomAssignments.length} / {maxAssignments}
                    </span>
                  </div>
                  <div
                    className="h-2 rounded-full overflow-hidden"
                    style={{ background: 'var(--bg-surface)' }}
                  >
                    <div
                      className="h-full transition-all duration-500"
                      style={{
                        width: `${(groomAssignments.length / maxAssignments) * 100}%`,
                        background: isFullyAssigned
                          ? 'var(--text-muted)'
                          : 'var(--gradient-stat-bar)',
                      }}
                    />
                  </div>
                </div>
              </Surface>

              {/* Personality Toggle */}
              <div className="mb-4">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedPersonalityId(expandedPersonalityId === groom.id ? null : groom.id)
                  }
                  className="w-full text-left text-xs type-label text-[var(--text-muted)] hover:text-[var(--gold-light)] transition-colors flex items-center justify-between py-1"
                  aria-expanded={expandedPersonalityId === groom.id}
                  data-testid={`personality-toggle-${groom.id}`}
                >
                  <span>Personality Details</span>
                  <span aria-hidden="true">{expandedPersonalityId === groom.id ? '▲' : '▼'}</span>
                </button>
                {expandedPersonalityId === groom.id && (
                  <div className="mt-2" data-testid={`personality-panel-${groom.id}`}>
                    <GroomPersonalityDisplay personality={groom.personality} />
                  </div>
                )}
              </div>

              {/* Performance metrics + assignment history toggle (Equoria-cbkw) */}
              <div className="mb-4">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedDetailId(expandedDetailId === groom.id ? null : groom.id)
                  }
                  className="w-full text-left text-xs type-label text-[var(--text-muted)] hover:text-[var(--gold-light)] transition-colors flex items-center justify-between py-1"
                  aria-expanded={expandedDetailId === groom.id}
                  data-testid={`groom-detail-toggle-${groom.id}`}
                >
                  <span>Performance &amp; History</span>
                  <span aria-hidden="true">{expandedDetailId === groom.id ? '▲' : '▼'}</span>
                </button>
                {expandedDetailId === groom.id && <GroomDetailPanel groomId={groom.id} enabled />}
              </div>

              {/* Assignments */}
              <div className="mb-6">
                <h4 className="type-label text-[var(--text-secondary)] mb-3 pb-1 border-b border-[var(--glass-border)]">
                  Current Assignments
                </h4>
                {groomAssignments.length === 0 ? (
                  <div className="py-4 text-center rounded-[var(--radius-md)] border-2 border-dashed border-[var(--glass-border)]">
                    <p className="text-[var(--text-muted)] text-sm italic">Available for Hire</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {groomAssignments.map((assignment) => (
                      <div key={assignment.id}>
                        <Surface
                          variant="subtle"
                          className="my-grooms__assignment flex items-center justify-between p-3"
                        >
                          <div className="flex-1">
                            <p className="text-sm font-bold text-[var(--text-primary)]">
                              <Link
                                to={`/horses/${assignment.foal.id}`}
                                className="hover:text-[var(--gold-light)] transition-colors"
                              >
                                {assignment.foal.name}
                              </Link>
                            </p>
                            <p className="text-[10px] type-label text-[var(--text-muted)]">
                              {/* Equoria-2dnd2: shared util (guard + canonical format). */}
                              Since {formatDate(assignment.startDate)}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleUnassignClick(assignment.id, groom.id)}
                            disabled={unassignMutation.isPending}
                            className="text-[var(--role-danger-text)] hover:bg-[var(--role-danger-bg)] hover:no-underline rounded-full"
                            title="Unassign Groom"
                            aria-label="Unassign Groom"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </Button>
                        </Surface>
                        {/* q173: a failed unassign shows beside the assignment it was for. */}
                        {unassignMutation.isError &&
                          unassignMutation.variables === assignment.id && (
                            <div className="mt-1">
                              <InlineError
                                message={`Could not unassign the groom. ${userMessageFor(unassignMutation.error).message}`}
                              />
                            </div>
                          )}
                      </div>
                    ))}
                  </div>
                )}
                {unassignFailedRowGone && (
                  <div ref={holdKeyboard} tabIndex={-1} className="mt-1">
                    <InlineError
                      message={`Could not unassign the groom. ${userMessageFor(unassignMutation.error).message}`}
                    />
                  </div>
                )}
              </div>

              {/* Assign Button */}
              <Button
                type="button"
                onClick={() => handleAssignClick(groom.id)}
                disabled={isFullyAssigned}
                variant={isFullyAssigned ? 'secondary' : 'default'}
                className="w-full"
              >
                {isFullyAssigned ? `Caring for ${maxAssignments} horses` : 'Assign to Horse'}
              </Button>

              {/* q285: Release when the groom roster is full (one click, no receipt). */}
              <GroomReleaseButton groomId={groom.id} groomName={groom.name} />
            </Surface>
          );
        })}
      </div>

      {/* Horse Picker Dialog (shown before the assign modal) — GameDialog per Equoria-o5hub.13.
          Overlay + blur owned by GameDialogOverlay (DECISIONS.md §4 single-blur rule). */}
      <GameDialog
        open={isHorsePickerOpen}
        onOpenChange={(open) => {
          if (!open) setIsHorsePickerOpen(false);
        }}
      >
        <GameDialogContent size="sm" data-testid="groom-assign-horse-picker">
          <GameDialogHeader>
            <GameDialogTitle>Pick a horse to assign</GameDialogTitle>
            <GameDialogDescription>
              Choose which of your horses this groom will care for.
            </GameDialogDescription>
          </GameDialogHeader>
          <GameDialogBody>
            {horsesLoading ? (
              <div className="text-sm text-[var(--text-muted)]">Loading horses…</div>
            ) : userHorses.length === 0 ? (
              <div className="text-sm text-[var(--text-muted)]">
                You don&apos;t own any horses yet. Acquire a horse before assigning a groom.
              </div>
            ) : (
              <ul className="max-h-80 overflow-y-auto space-y-2">
                {userHorses.map((horse) => (
                  <li key={horse.id}>
                    <button
                      type="button"
                      onClick={() =>
                        handleHorsePicked({
                          id: Number(horse.id),
                          name: horse.name,
                        })
                      }
                      data-testid={`groom-assign-horse-option-${horse.id}`}
                      className="w-full flex items-center justify-between px-4 py-2 rounded-[var(--radius-md)] text-sm transition-colors text-[var(--text-primary)] border border-[var(--glass-border)] hover:bg-[var(--glass-hover)]"
                    >
                      <span>{horse.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </GameDialogBody>
          <GameDialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsHorsePickerOpen(false)}
              data-testid="groom-assign-horse-picker-cancel"
            >
              Cancel
            </Button>
          </GameDialogFooter>
        </GameDialogContent>
      </GameDialog>

      {/* Assign Groom Modal */}
      {isAssignModalOpen && selectedHorseId && (
        <AssignGroomModal
          isOpen={isAssignModalOpen}
          onClose={() => setIsAssignModalOpen(false)}
          horseId={selectedHorseId}
          horseName={selectedHorseName}
          onAssignmentComplete={handleAssignmentComplete}
          availableGrooms={finalGrooms}
        />
      )}
    </div>
  );
};

export default MyGroomsDashboard;
