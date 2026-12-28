/**
 * PublicPlayerProfilePage — Read-only public profile for another player
 * (`/players/:username`, Equoria-h3b6u / BF-02).
 *
 * Displays only safe public facts returned by GET /api/v1/users/public/:username:
 * username, stable name, bio, level, horse count, and public horses linking to
 * `/horses/:id`, and the friend line (Equoria-korit.2). Never displays PII, email, or private account settings.
 */

import React from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { User, Home, ArrowLeft } from 'lucide-react';
import { PageContainer } from '@/components/layout/PageContainer';
import { PageHeader } from '@/components/layout/PageHeader';
import { Surface } from '@/components/ui/Surface';
import { PageLoading, ErrorState } from '@/components/ui/state';
import { EmptyState } from '@/components/ui/EmptyState';
import { usersApi, type ApiError, type PublicPlayerProfile } from '@/lib/api-client';
import { userMessageFor } from '@/lib/http/userMessage';
import { HorsePicture } from '@/components/horse/HorsePicture';
import { FriendLine } from '@/components/community/FriendLine';
import { useProfile } from '@/hooks/useAuth';

const PublicPlayerProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { username = '' } = useParams<{ username: string }>();
  const trimmedUsername = username.trim();
  const me = useProfile().data?.user?.username;

  const { data, isLoading, isError, error, refetch } = useQuery<
    { player: PublicPlayerProfile },
    ApiError
  >({
    queryKey: ['users', 'publicProfile', trimmedUsername],
    queryFn: () => usersApi.getPublicProfile(trimmedUsername),
    enabled: trimmedUsername.length > 0,
    staleTime: 60_000,
  });

  if (isLoading) {
    return <PageLoading label="Loading player profile…" />;
  }

  if (isError) {
    if (error?.statusCode === 404) {
      return (
        <PageContainer variant="narrow" padded={false} className="pb-12">
          <EmptyState
            variant="no-results"
            icon={<User className="h-8 w-8" aria-hidden="true" />}
            title="Player not found"
            description={`No equestrian named "${trimmedUsername}" was found.`}
            primaryAction={{
              label: 'Back to Player Search',
              onClick: () => navigate('/players'),
            }}
          />
        </PageContainer>
      );
    }
    const msg = userMessageFor(error);
    return (
      <ErrorState
        severity="page"
        title={msg.title}
        message={msg.message}
        retry={msg.retryable ? { label: 'Try Again', onClick: () => void refetch() } : undefined}
      />
    );
  }

  const player = data?.player;
  if (!player) {
    return (
      <PageContainer variant="narrow" padded={false} className="pb-12">
        <EmptyState
          variant="no-results"
          icon={<User className="h-8 w-8" aria-hidden="true" />}
          title="Player not found"
          description="This player profile is not available."
          primaryAction={{
            label: 'Back to Player Search',
            onClick: () => navigate('/players'),
          }}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer
      variant="narrow"
      padded={false}
      className="pb-12"
      data-testid="public-player-profile-page"
    >
      <div className="mb-4">
        <Link
          to="/players"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--gold-400)] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Player Search
        </Link>
      </div>

      <PageHeader
        title={player.username}
        subtitle={
          player.stableName
            ? `${player.stableName} · Level ${player.level}`
            : `Level ${player.level}`
        }
        icon={<User className="w-5 h-5 text-[var(--gold-400)]" aria-hidden="true" />}
        metadata={
          me !== undefined &&
          me !== player.username && <FriendLine key={player.username} username={player.username} />
        }
        className="mb-6"
      />

      <div className="space-y-6">
        <Surface variant="panel" className="space-y-3" data-testid="public-player-summary">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
              <Home className="w-4 h-4 text-[var(--gold-400)]" aria-hidden="true" />
              <span>{player.stableName || 'Unnamed Stable'}</span>
            </div>
            <span className="text-sm text-[var(--text-muted)]">
              {player.horseCount} {player.horseCount === 1 ? 'horse' : 'horses'}
            </span>
          </div>
          {player.bio && (
            <p className="text-sm text-[var(--text-primary)] whitespace-pre-line">{player.bio}</p>
          )}
        </Surface>

        <section aria-label={`${player.username}'s horses`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <h2 className="type-label">Stable Horses</h2>
            {player.horseCount > player.horses.length && (
              <p
                className="text-xs text-[var(--text-muted)]"
                data-testid="public-player-horses-truncated"
              >
                Showing the latest {player.horses.length} of {player.horseCount} horses.
              </p>
            )}
          </div>
          {player.horses.length === 0 ? (
            <EmptyState
              variant="no-results"
              icon={<Home className="h-8 w-8" aria-hidden="true" />}
              title="No horses in this stable yet"
              description="Check back later to see horses kept here."
            />
          ) : (
            <Surface variant="panel">
              <ul
                className="divide-y divide-[var(--glass-border)]"
                data-testid="public-player-horses"
              >
                {player.horses.map((horse) => {
                  const facts = [horse.breed, `${horse.age ?? '?'} yr`, horse.sex, horse.color]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <li
                      key={horse.id}
                      className="flex items-center gap-4 py-3 first:pt-0 last:pb-0"
                    >
                      <HorsePicture
                        imageUrl={horse.imageUrl}
                        breed={horse.breed}
                        alt=""
                        size="profile"
                      />
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/horses/${horse.id}`}
                          className="font-medium text-[var(--text-primary)] hover:text-[var(--gold-400)] transition-colors block truncate"
                        >
                          {horse.name}{' '}
                          <span className="type-record text-xs text-[var(--text-muted)]">
                            #{horse.id}
                          </span>
                        </Link>
                        <p className="text-xs text-[var(--text-muted)] truncate">{facts}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Surface>
          )}
        </section>
      </div>
    </PageContainer>
  );
};

export default PublicPlayerProfilePage;
