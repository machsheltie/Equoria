/**
 * MessageThreadPage — Thread detail view (Epic 19B-1)
 *
 * Shows a single forum thread with all its posts and allows replies.
 * Increments view count on mount (deduplicated server-side per hour).
 *
 * Route: /message-board/:threadId
 *
 * Migrated to the canonical design system (Equoria-o5hub community lane):
 * PageContainer(content) + PageHeader, Surface panels for posts/reply box,
 * canonical Textarea, Skeleton / ErrorState / EmptyState async states,
 * role-token colors. Long thread titles and post bodies wrap (break-words).
 *
 * Equoria-10fyr (owner ruling BF-09B-10): a player may mute or block the writer of
 * someone else's post from the post itself. Posts by players they muted or blocked
 * are left out by the server; the page says how many, since the player chose it.
 *
 * Equoria-sj8f3 (Stacey's answer Q-DESK-495 B): a direct link to a thread whose writer
 * the player muted or blocked says only that it is hidden, with a link to Settings.
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { MessageSquare, ArrowLeft, Send, Pin, Clock } from 'lucide-react';
import PageHeader from '@/components/layout/PageHeader';
import { PageContainer } from '@/components/layout/PageContainer';
import { Surface } from '@/components/ui/Surface';
import { Button } from '@/components/ui/button';
import { GameBadge } from '@/components/ui/game';
import { Textarea } from '@/components/ui/form';
import { Skeleton, ErrorState, InlineError } from '@/components/ui/state';
import EmptyState from '@/components/ui/EmptyState';
import { PostReport } from '@/components/forum/PostReport';
import {
  PlayerSafetyControls,
  PlayerSafetyUnavailableNotice,
} from '@/components/community/PlayerSafetyControls';
import { SalesHorseCard } from '@/components/community/SalesHorseCard';
import { PostStewardTools } from '@/components/forum/PostStewardTools';
import { forumPostErrorMessage, heldLabel } from '@/components/forum/forumModeration';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { useThread, useCreatePost, useIncrementView } from '@/hooks/api/useForum';
import type { ForumPost } from '@/lib/api-client';
import { postMaxLength } from '@/constants/communityTextLimits';
import { characterCount } from '@/lib/utils/textLength';
import { useLimitedText } from '@/hooks/useLimitedText';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  return `${Math.floor(h / 24)}d ago`;
}

const stewardRoles = ['moderator', 'admin', 'owner'];

/**
 * A post that goes with a steward's keyboard on it leaves it on the writer's name of the post
 * now in its place, or on the way back to the board when no post is shown (Equoria-r4j5y).
 */
function useRestOnNextPost() {
  const list = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLAnchorElement>(null);
  const goneFrom = useRef<number | null>(null);
  // React runs the returned clean-up while the post is still on the page.
  const going = useCallback((card: Element | null) => {
    if (!card) return undefined;
    return () => {
      if (!card.contains(document.activeElement)) return;
      goneFrom.current = Array.from(card.parentElement?.children ?? []).indexOf(card);
    };
  }, []);
  useLayoutEffect(() => {
    if (goneFrom.current === null) return;
    const writers = list.current?.querySelectorAll<HTMLElement>('[data-post-writer]') ?? [];
    (writers[Math.min(goneFrom.current, writers.length - 1)] ?? back.current)?.focus();
    goneFrom.current = null;
  });
  return { list, back, going };
}

const PostCard: React.FC<{
  /** Told when the card leaves the page; given where a steward has the tools. */
  going: React.RefCallback<Element>;
  post: ForumPost;
  isFirst: boolean;
  /** Stewards other than the author get the moderation tools (the server re-checks). */
  canModerate: boolean;
  /** A signed-in player reading someone else's published post may report it (q382). */
  canReport: boolean;
  /** ...and mute or block its writer (Equoria-10fyr); stewards see everyone and are
   * never muted or blocked, so their posts carry no such controls. */
  canBlock: boolean;
  onThreadRemoved: () => void;
}> = ({ going, post, isFirst, canModerate, canReport, canBlock, onThreadRemoved }) => (
  <Surface
    ref={canModerate ? going : undefined}
    variant="panel"
    className={isFirst ? 'border-[var(--role-accent-border)]' : undefined}
    data-testid={`post-${post.id}`}
  >
    <div className="flex items-start gap-3">
      <div
        className="flex-shrink-0 w-8 h-8 rounded-full bg-[var(--role-accent-bg)] border border-[var(--role-accent-border)] flex items-center justify-center text-xs font-bold text-[var(--gold-light)] uppercase"
        aria-hidden="true"
      >
        {post.author.username[0]}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
          <span
            tabIndex={-1}
            data-post-writer=""
            className="text-sm font-semibold text-role-primary break-words"
          >
            {post.author.username}
          </span>
          {isFirst && (
            <GameBadge variant="primary" className="text-[10px]">
              OP
            </GameBadge>
          )}
          <span className="text-xs text-role-muted flex items-center gap-1">
            <Clock className="w-3 h-3" aria-hidden="true" />
            {relativeTime(post.createdAt)}
          </span>
          {post.status === 'held' && (
            <GameBadge variant="secondary" className="text-[10px]">
              {heldLabel}
            </GameBadge>
          )}
        </div>
        <p className="text-sm text-role-secondary leading-relaxed whitespace-pre-wrap break-words">
          {post.content}
        </p>
        {(canReport || canBlock) && (
          <div className="community-actions">
            {canReport && (
              <PostReport
                threadId={post.threadId}
                postId={post.id}
                reported={post.reportedByMe === true}
              />
            )}
            {canBlock && (
              <PlayerSafetyControls userId={post.author.id} username={post.author.username} />
            )}
          </div>
        )}
        {canModerate && (
          <PostStewardTools
            postId={post.id}
            content={post.content}
            isFirst={isFirst}
            onThreadRemoved={onThreadRemoved}
          />
        )}
      </div>
    </div>
  </Surface>
);

const MessageThreadPage: React.FC = () => {
  const { threadId } = useParams<{ threadId: string }>();
  const id = parseInt(threadId ?? '0', 10);

  const { thread, posts, hiddenPostCount, threadHidden, horseCard, isLoading, error } = useThread(
    id || null
  );
  const createPost = useCreatePost();
  const incrementView = useIncrementView();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const auth = useOptionalAuth();
  const isSteward = stewardRoles.includes(auth?.userRole ?? 'user');
  const viewerId = auth?.user?.id === undefined ? undefined : String(auth.user.id);
  // Stewards see everyone and are never muted or blocked (Equoria-10fyr).
  const canBlock = (post: ForumPost) =>
    !isSteward &&
    viewerId !== undefined &&
    post.author.id !== viewerId &&
    post.author.isSteward !== true;
  const { list, back, going } = useRestOnNextPost();

  const [reply, setReply] = useState('');
  const replyBox = useLimitedText(reply, setReply, postMaxLength);

  useEffect(() => {
    if (id) incrementView.mutate(id);
  }, [id]); // incrementView ref is stable — intentionally omitted

  const handleReply = () => {
    if (!reply.trim() || createPost.isPending) return;
    // The typed reply stays in the box until the server accepts it (§2).
    createPost.mutate({ threadId: id, content: reply.trim() }, { onSuccess: () => setReply('') });
  };

  const sectionLabel = thread?.section
    ? thread.section.charAt(0).toUpperCase() + thread.section.slice(1)
    : 'Thread';

  return (
    <div className="min-h-screen">
      <PageContainer variant="content" padded={false} className="pb-8">
        <PageHeader
          title={
            isLoading
              ? 'Loading…'
              : threadHidden
                ? 'Hidden thread'
                : (thread?.title ?? 'Thread not found')
          }
          subtitle={
            thread
              ? `${posts.length} post${posts.length !== 1 ? 's' : ''} · ${sectionLabel}`
              : undefined
          }
          icon={<MessageSquare className="w-5 h-5 text-[var(--gold-400)]" aria-hidden="true" />}
          className="mb-6"
        />

        <Link
          ref={back}
          onKeyDown={ignoreHeldEnter}
          to="/message-board"
          className="inline-flex items-center gap-2 text-sm text-role-muted hover:text-[var(--text-secondary)] transition-colors mb-6"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Message Board
        </Link>

        {thread && (
          <Surface variant="panel" className="flex items-center gap-3 mb-6">
            {thread.isPinned && (
              <Pin className="w-4 h-4 text-[var(--gold-400)] flex-shrink-0" aria-hidden="true" />
            )}
            <div className="text-xs text-role-muted min-w-0 break-words">
              Posted by{' '}
              <span className="text-role-secondary font-medium">{thread.author.username}</span>
              {thread.tags.length > 0 && (
                <span className="ml-2">
                  {thread.tags.map((tag) => (
                    <span
                      key={tag}
                      className="ml-1 px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-[var(--role-neutral-bg)] text-[var(--role-neutral-text)] border border-[var(--role-neutral-border)]"
                    >
                      {tag}
                    </span>
                  ))}
                </span>
              )}
            </div>
          </Surface>
        )}

        {thread && horseCard && <SalesHorseCard card={horseCard} />}

        {isLoading && (
          <div className="space-y-3" role="status" aria-busy="true" aria-label="Loading thread">
            {[1, 2, 3].map((n) => (
              <Skeleton.Rect key={n} className="h-24" rounded="lg" />
            ))}
          </div>
        )}

        {error && !isLoading && (
          <ErrorState
            title="Could not load thread"
            message="Check your connection and try again."
            retry={{
              label: 'Retry',
              onClick: () => queryClient.invalidateQueries({ queryKey: ['forum', 'thread', id] }),
            }}
          />
        )}

        {!isLoading && !error && threadHidden && (
          <p className="text-sm text-role-muted mb-8" data-testid="hidden-thread-note">
            This thread is hidden because you muted or blocked its writer. You can change that in{' '}
            <Link
              to="/settings?section=blocked"
              className="text-[var(--link-gold)] underline underline-offset-2"
            >
              Settings
            </Link>
            .
          </p>
        )}

        {!isLoading && !error && !thread && !threadHidden && (
          <EmptyState
            variant="unavailable"
            icon={<MessageSquare className="h-8 w-8 text-[var(--gold-400)]" aria-hidden="true" />}
            title="Thread not found"
            description="This thread may have been removed."
          />
        )}

        {!isLoading && !error && posts.length > 0 && (
          <div ref={list} className="space-y-3 mb-8" data-testid="post-list">
            {posts.map((post, idx) => (
              <PostCard
                key={post.id}
                going={going}
                post={post}
                isFirst={idx === 0}
                canModerate={isSteward && post.author.id !== viewerId}
                canReport={
                  viewerId !== undefined && post.author.id !== viewerId && post.status !== 'held'
                }
                canBlock={canBlock(post)}
                onThreadRemoved={() => navigate('/message-board')}
              />
            ))}
            {/* Said once for the page, not on every post (Equoria-z13w4). */}
            <PlayerSafetyUnavailableNotice active={posts.some(canBlock)} />
          </div>
        )}

        {!isLoading && !error && thread && hiddenPostCount > 0 && (
          <p className="text-sm text-role-muted mb-8" data-testid="hidden-post-note">
            {hiddenPostCount === 1
              ? '1 post is hidden because you muted or blocked its writer.'
              : `${hiddenPostCount} posts are hidden because you muted or blocked their writers.`}{' '}
            You can change that in{' '}
            <Link
              to="/settings?section=blocked"
              className="text-[var(--link-gold)] underline underline-offset-2"
            >
              Settings
            </Link>
            .
          </p>
        )}

        {!isLoading && thread && (
          <Surface variant="panel" data-testid="reply-box">
            <h3 className="text-sm font-semibold text-role-secondary mb-3">Leave a reply</h3>
            <Textarea
              className="resize-none mb-3"
              rows={4}
              placeholder="Write your reply…"
              value={reply}
              {...replyBox}
              data-testid="reply-input"
              aria-label="Reply"
            />
            {createPost.isError && (
              <InlineError message={forumPostErrorMessage(createPost.error)} className="mb-3" />
            )}
            <div className="flex items-center justify-between">
              <span className="text-xs text-role-muted">
                {characterCount(reply)}/{postMaxLength}
              </span>
              <Button
                type="button"
                onClick={handleReply}
                disabled={!reply.trim() || createPost.isPending}
                data-testid="submit-reply"
              >
                <Send className="w-3.5 h-3.5" />
                {createPost.isPending ? 'Posting…' : 'Post Reply'}
              </Button>
            </div>
          </Surface>
        )}
      </PageContainer>
    </div>
  );
};

export default MessageThreadPage;
