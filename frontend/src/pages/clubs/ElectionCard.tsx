/**
 * ElectionCard (extracted from ClubsPage — ClubsPage split under Equoria-m0ye2)
 *
 * Renders one running President vote: its last day, the form to stand, and the
 * candidates with their statements and vote buttons. A run-off is between the
 * tied candidates, so it has no form; a member who has voted or stands sees
 * that instead of the control (Equoria-wy2jn). Owns its own nominate / vote
 * mutations and local form state.
 *
 * Migrated to canonical primitives (Equoria-o5hub community lane):
 * Surface panel/subtle, canonical Input, role-token colors. Action hierarchy
 * (D-08): standing keeps the single gold primary on the card; per-candidate
 * Vote buttons are secondary.
 */

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Surface } from '@/components/ui/Surface';
import { Input } from '@/components/ui/form';
import { InlineError, SectionLoading } from '@/components/ui/state';
import { actionMessageFor } from '@/lib/http/actionMessage';
import { clubStatementMaxLength } from '@/constants/clubTextLimits';
import { limitTextInput } from '@/lib/utils/textLength';
import { nominateRefused, nominateRefusedByCode, voteRefused } from './clubMessages';
import { ClubQueryError } from './ClubQueryError';
import { lastVotingDay } from './clubVoteDates';
import { useVote, useNominate, useElectionResults } from '@/hooks/api/useClubs';
import type { ClubElection, ElectionCandidate } from '@/lib/api-client';

export const ElectionCard: React.FC<{ election: ClubElection; isMember: boolean }> = ({
  election,
  isMember,
}) => {
  const results = useElectionResults(election.id);
  const vote = useVote(election.id);
  const nominate = useNominate(election.id);
  const [statement, setStatement] = useState('');
  const [showNominate, setShowNominate] = useState(false);

  // Unknown until the request succeeds: a pending or failed read is not "no candidates".
  const candidates: ElectionCandidate[] = results.data?.candidates ?? [];
  const viewer = results.data?.viewer;
  const votedFor = viewer?.votedCandidateId ?? null;
  const votedName = candidates.find((c) => c.id === votedFor)?.user.username;
  const isRunoff = election.runoffOfId != null;
  const canAct = isMember && election.status === 'open';
  const canStand = canAct && !isRunoff && !!results.data && !viewer?.standing;

  return (
    <Surface variant="panel" className="mb-3" data-testid={`election-${election.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-role-primary">
            {isRunoff ? 'Run-off' : 'President vote'}
          </h4>
          <p className="text-xs text-role-muted">
            Last day to vote: {lastVotingDay(election.endsAt)}.
          </p>
        </div>
        {canStand && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              nominate.reset();
              setShowNominate((v) => !v);
            }}
          >
            Stand for president
          </Button>
        )}
      </div>

      {isRunoff && (
        <p className="text-xs text-role-secondary mb-2">
          The vote for president was tied, so it is between the tied candidates.
        </p>
      )}
      {viewer?.standing && (
        <p className="text-xs text-role-secondary mb-2">You are standing in this vote.</p>
      )}
      {votedFor !== null && (
        <p className="text-xs text-role-secondary mb-2 break-words" role="status">
          {votedName ? `You voted for ${votedName}.` : 'You have voted.'}
        </p>
      )}

      {/* Nominate form */}
      {showNominate && canStand && (
        <div className="mb-3">
          <Input
            className="mb-2 text-xs"
            placeholder="Optional statement…"
            value={statement}
            onChange={(e) =>
              setStatement(limitTextInput(e.target, statement, clubStatementMaxLength))
            }
            aria-label="Nomination statement"
          />
          <Button
            type="button"
            size="sm"
            disabled={nominate.isPending}
            onClick={() => {
              // The statement stays until the server accepts the nomination (§2).
              nominate.mutate(statement, {
                onSuccess: () => {
                  setShowNominate(false);
                  setStatement('');
                },
              });
            }}
          >
            {nominate.isPending ? 'Submitting…' : 'Submit Nomination'}
          </Button>
          {nominate.isError && (
            <InlineError
              message={actionMessageFor(nominate.error, nominateRefused, nominateRefusedByCode)}
              className="mt-2"
            />
          )}
        </div>
      )}

      {/* Candidates: loading, then error with retry, then empty only after success (§1) */}
      {!results.data && results.isError ? (
        <ClubQueryError error={results.error} onRetry={() => void results.refetch()} />
      ) : !results.data ? (
        <SectionLoading label="Loading candidates" minHeight="48px" />
      ) : candidates.length > 0 ? (
        <div className="space-y-2">
          {candidates.map((c) => (
            <Surface
              key={c.id}
              variant="subtle"
              className="flex items-center justify-between text-xs text-role-secondary p-2"
            >
              <div className="min-w-0 mr-3">
                <span className="font-medium break-words">{c.user.username}</span>
                {c.statement && <p className="text-role-muted break-words">{c.statement}</p>}
              </div>
              <div className="flex items-center gap-3 flex-shrink-0">
                <span className="text-role-muted">
                  {c.voteCount} {c.voteCount === 1 ? 'vote' : 'votes'}
                </span>
                {canAct && votedFor === null && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={vote.isPending}
                    onClick={() => vote.mutate(c.id)}
                  >
                    Vote
                  </Button>
                )}
              </div>
            </Surface>
          ))}
        </div>
      ) : (
        <p className="text-xs text-role-muted">
          {isRunoff ? 'Nobody is left to vote for in this run-off.' : 'No candidates yet.'}
        </p>
      )}
      {vote.isError && (
        <InlineError message={actionMessageFor(vote.error, voteRefused)} className="mt-2" />
      )}
    </Surface>
  );
};
