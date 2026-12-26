/**
 * PlayerSearchPage — Community Player Search (`/players`, Equoria-h3b6u / BF-02).
 *
 * Replaces Messages in the Community submenu (Messages stays in the top HUD bar).
 * Queries GET /api/v1/users/search?username=... (prefix-only, PII-free) and links
 * each matching player directly to their public profile at `/players/:username`.
 * Until a search is typed, the friends register is under the box (Equoria-korit.2).
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Search, User, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Surface } from '@/components/ui/Surface';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { Skeleton, ErrorState } from '@/components/ui/state';
import { EmptyState } from '@/components/ui/EmptyState';
import { FriendsRegister } from '@/components/community/FriendsRegister';
import { usersApi } from '@/lib/api-client';
import { userMessageFor } from '@/lib/http/userMessage';

const searchDebounceMs = 250;
const minQueryLength = 2;

const PlayerSearchPage: React.FC = () => {
  const [inputValue, setInputValue] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const trimmed = inputValue.trim();
    const timer = window.setTimeout(() => {
      setDebouncedQuery((prev) => {
        if (prev !== trimmed) setPage(1);
        return trimmed;
      });
    }, searchDebounceMs);
    return () => window.clearTimeout(timer);
  }, [inputValue]);

  const queryReady = debouncedQuery.length >= minQueryLength;

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['users', 'search', debouncedQuery, page],
    queryFn: () => usersApi.search(debouncedQuery, page),
    enabled: queryReady,
    staleTime: 30_000,
  });

  const players = data?.users ?? [];
  const pagination = data?.pagination;
  const errorMsg = isError ? userMessageFor(error) : null;
  const hasMultiplePages = Boolean(pagination && (page > 1 || pagination.hasMore));
  const totalPages = pagination
    ? Math.max(1, Math.ceil(pagination.total / Math.max(1, pagination.limit)))
    : 1;

  return (
    <PageContainer
      variant="narrow"
      padded={false}
      className="pb-12"
      data-testid="player-search-page"
    >
      <PageHeader
        title="Player Search"
        subtitle="Find fellow equestrians by username and visit their public stable profile."
        icon={<Search className="w-5 h-5 text-[var(--gold-400)]" aria-hidden="true" />}
        className="mb-6"
      />

      <Surface variant="panel" className="mb-6">
        <label
          htmlFor="player-search-input"
          className="block text-sm font-medium text-[var(--text-secondary)] mb-2"
        >
          Search by username
        </label>
        <div className="relative">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)] pointer-events-none"
            aria-hidden="true"
          />
          <Input
            id="player-search-input"
            type="text"
            placeholder="Enter at least 2 characters of a username…"
            aria-label="Search players by username"
            data-testid="player-search-input"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            className="pl-9"
          />
        </div>
        <p className="mt-2 text-xs text-[var(--text-muted)]">
          Matches the start of a player&apos;s username (minimum {minQueryLength} characters).
        </p>
      </Surface>

      {!queryReady ? (
        <>
          <p className="player-search-prompt">
            <strong className="player-search-prompt__title">Search the Equoria community</strong>
            Type at least {minQueryLength} characters of a username to look up a player.
          </p>
          <FriendsRegister />
        </>
      ) : isLoading ? (
        <Surface variant="panel" role="status" aria-label="Searching players">
          <div className="space-y-3" data-testid="player-search-loading">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3 py-2">
                <Skeleton.Rect className="w-10 h-10 rounded-full" />
                <Skeleton.Line className="w-40" />
              </div>
            ))}
          </div>
        </Surface>
      ) : isError && errorMsg ? (
        <ErrorState
          title={errorMsg.title}
          message={errorMsg.message}
          retry={
            errorMsg.retryable ? { label: 'Try Again', onClick: () => void refetch() } : undefined
          }
        />
      ) : players.length === 0 ? (
        <EmptyState
          variant="no-results"
          icon={<Search className="h-8 w-8" aria-hidden="true" />}
          title="No players found"
          description={`No player usernames start with "${debouncedQuery}".`}
        />
      ) : (
        <div className="space-y-4">
          {pagination && (
            <p className="text-xs text-[var(--text-muted)]" data-testid="player-search-count">
              Showing {pagination.offset + 1}–{pagination.offset + players.length} of{' '}
              {pagination.total} matching {pagination.total === 1 ? 'player' : 'players'}
            </p>
          )}
          <Surface variant="panel">
            <ul
              className="divide-y divide-[var(--glass-border)]"
              data-testid="player-search-results"
              aria-label="Matching players"
            >
              {players.map((player) => (
                <li key={player.id} className="py-3 first:pt-0 last:pb-0">
                  <Link
                    to={`/players/${encodeURIComponent(player.username)}`}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] px-2 py-2 hover:bg-[var(--glass-surface-subtle-bg)] transition-colors group"
                    data-testid={`player-result-${player.username}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-[var(--bg-twilight)] border border-[var(--gold-dim)] flex items-center justify-center flex-shrink-0 text-[var(--gold-light)]">
                        <User className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <span className="font-medium text-[var(--text-primary)] group-hover:text-[var(--gold-400)] truncate">
                        {player.username}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] group-hover:text-[var(--gold-400)]">
                      View profile
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Surface>
          {hasMultiplePages && (
            <div
              className="flex items-center justify-center gap-3"
              data-testid="player-search-pagination"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </Button>
              <span className="text-sm text-[var(--text-muted)]">
                Page {page} of {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!pagination?.hasMore}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next page"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}
    </PageContainer>
  );
};

export default PlayerSearchPage;
