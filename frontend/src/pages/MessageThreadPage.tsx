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
 *
 * Equoria-1g867: the posts load a page at a time, both ways. A link can open the thread at one
 * post or at the newest replies (threadView.ts), and the keyboard's place goes there once.
 * Posts once loaded stay through a failed read, which says so with a Try Again; only a thread
 * that is gone takes them away.
 */

import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link, useLocation, useNavigate } from 'react-router';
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
import ListReloadNotice from '@/components/common/ListReloadNotice';
import { PostReport } from '@/components/forum/PostReport';
import { LongText } from '@/components/community/LongText';
import {
  PlayerSafetyControls,
  PlayerSafetyUnavailableNotice,
} from '@/components/community/PlayerSafetyControls';
import { SalesHorseCard } from '@/components/community/SalesHorseCard';
import { PostStewardTools } from '@/components/forum/PostStewardTools';
import { ThreadMore } from '@/components/forum/ThreadMore';
import { placeFrom, threadViewFrom, type PlaceState } from '@/components/forum/threadView';
import { forumPostErrorMessage, heldLabel } from '@/components/forum/forumModeration';
import { useOptionalAuth } from '@/contexts/AuthContext';
import { useThread, useCreatePost, useIncrementView } from '@/hooks/api/useForum';
import type { ForumPost } from '@/lib/api-client';
import { postMaxLength } from '@/constants/communityTextLimits';
import { characterCount } from '@/lib/utils/textLength';
import { useLimitedText } from '@/hooks/useLimitedText';
import { focusInView } from '@/lib/focusInView';
import { userMessageFor } from '@/lib/http/userMessage';
import '@/styles/threadReload.css';

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** Waits until what was just read is on the page, and the browser has kept the player's place. */
async function shown() {
  const timer = () => new Promise((resolve) => setTimeout(resolve));
  await timer();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await timer();
}

const stewardRoles = ['moderator', 'admin', 'owner'];
const placeLinkClass =
  'inline-flex items-center min-h-11 text-sm text-[var(--link-gold)] underline underline-offset-2';

const PostCard: React.FC<{
  post: ForumPost;
  isFirst: boolean;
  /** Stewards other than the author get the moderation tools (the server re-checks). */
  canModerate: boolean;
  /** A signed-in player reading someone else's published post may report it (q382). */
  canReport: boolean;
  /** ...and mute or block its writer (Equoria-10fyr); stewards see everyone and are
   * never muted or blocked, so their posts carry no such controls. */
  canBlock: boolean;
  onRemoved: (removed: 'post' | 'thread') => void;
}> = ({ post, isFirst, canModerate, canReport, canBlock, onRemoved }) => (
  <Surface
    variant="panel"
    className={isFirst ? 'border-[var(--role-accent-border)]' : undefined}
    data-testid={`post-${post.id}`}
    data-entry-id={post.id}
    tabIndex={-1}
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
          <span className="text-sm font-semibold text-role-primary break-words">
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
        <LongText
          text={post.content}
          what="post"
          className="text-sm text-role-secondary leading-relaxed"
        />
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
            key={post.content}
            postId={post.id}
            content={post.content}
            isFirst={isFirst}
            onRemoved={onRemoved}
          />
        )}
      </div>
    </div>
  </Surface>
);

const MessageThreadPage: React.FC = () => {
  const { threadId } = useParams<{ threadId: string }>();
  const id = parseInt(threadId ?? '0', 10);

  const { search, state, key: visit } = useLocation();
  const view = threadViewFrom(search, state);
  const {
    thread,
    posts,
    idsByPage,
    postCount,
    hiddenPostCount,
    threadHidden,
    horseCard,
    isLoading,
    isFetching,
    error,
    reread,
    later,
    earlier,
  } = useThread(id || null, view, visit);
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
  const onRemoved = (removed: 'post' | 'thread') => {
    if (removed === 'thread') navigate('/message-board');
  };

  const [reply, setReply] = useState('');
  const replyBox = useLimitedText(reply, setReply, postMaxLength);

  // The post this visit opened for takes the keyboard's place, once.
  const listRef = useRef<HTMLDivElement>(null);
  const reloadRef = useRef<HTMLDivElement>(null);
  const hiddenNoteRef = useRef<HTMLParagraphElement>(null);
  /**
   * The first post in sight under the words and Try Again, or the words of a hidden thread: the
   * keyboard's place when they go.
   */
  const besideReload = {
    get current() {
      const under = reloadRef.current?.getBoundingClientRect().bottom ?? 0;
      const entries = listRef.current?.querySelectorAll<HTMLElement>('[data-entry-id]');
      const all = [...(entries ?? [])];
      const inSight = all.find((post) => post.getBoundingClientRect().bottom > under);
      return inSight ?? all[0] ?? hiddenNoteRef.current;
    },
  };
  const [placedVisit, setPlacedVisit] = useState<string | null>(null);
  const place = view.post ?? placeFrom(state) ?? (view.at ? posts.at(-1)?.id : undefined);
  const placeId = place === 'first' ? posts[0]?.id : place;
  const placeShown = posts.some((post) => post.id === placeId);
  useEffect(() => {
    if (!placeShown || placedVisit === visit) return;
    setPlacedVisit(visit);
    focusInView(listRef.current?.querySelector(`[data-entry-id="${placeId}"]`) ?? null);
  }, [placeShown, placeId, placedVisit, visit]);

  // Not loaded is not the same as gone: a later page may still hold it.
  const linked = view.post;
  const linkedIsGone =
    linked !== undefined &&
    placedVisit !== visit &&
    !placeShown &&
    (!later.hasMore || posts.some((post) => post.id > linked));

  // A reply that is not among the posts once they are read again is past them: go to it.
  const [posted, setPosted] = useState<{
    post: ForumPost;
    visit: string;
    readFailed: boolean;
  } | null>(null);
  const isWriting = reply.trim() !== '';
  const atNewest = view.at === 'newest';
  const readFailed = Boolean(error || reread.failure);
  useEffect(() => {
    if (!posted) return;
    // The player has gone to another part of the thread since.
    if (posted.visit !== visit) {
      setPosted(null);
      return;
    }
    if (isFetching) return;
    if (readFailed) {
      if (!posted.readFailed) setPosted({ ...posted, readFailed });
      return;
    }
    setPosted(null);
    const { post } = posted;
    if (post.threadId !== id || posts.some(({ id: shown }) => shown === post.id)) return;
    // That read can come much later than the reply: a form open by then is not closed for it, and
    // a next reply not left.
    if (posted.readFailed && (isWriting || listRef.current?.querySelector('form'))) return;
    const toIt: PlaceState = { placeOn: post.id };
    navigate('?at=newest', { state: toIt, replace: atNewest });
  }, [posted, visit, isWriting, isFetching, readFailed, posts, id, atNewest, navigate]);

  useEffect(() => {
    if (id) incrementView.mutate(id);
  }, [id]); // incrementView ref is stable — intentionally omitted

  const handleReply = () => {
    if (!reply.trim() || createPost.isPending) return;
    // The typed reply stays in the box until the server accepts it (§2).
    createPost.mutate(
      { threadId: id, content: reply.trim() },
      {
        onSuccess: ({ post }) => {
          setReply('');
          setPosted({ post, visit, readFailed: false });
        },
      }
    );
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
            thread ? `${postCount} post${postCount !== 1 ? 's' : ''} · ${sectionLabel}` : undefined
          }
          icon={<MessageSquare className="w-5 h-5 text-[var(--gold-400)]" aria-hidden="true" />}
          className="mb-6"
        />

        <Link
          to="/message-board"
          className="inline-flex items-center gap-2 text-sm text-role-muted hover:text-[var(--text-secondary)] transition-colors mb-6"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Message Board
        </Link>

        {thread && (
          <Surface
            variant="panel"
            className={`flex items-center gap-3 ${later.hasMore || earlier.hasMore ? 'mb-2' : 'mb-6'}`}
          >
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

        {thread && (later.hasMore || earlier.hasMore) && (
          <div className="flex flex-wrap gap-x-6 mb-4">
            {earlier.hasMore && (
              <Link
                to={`/message-board/${id}`}
                state={{ placeOn: 'first' } satisfies PlaceState}
                // A thread opened at a post has this same address: Back still returns to it.
                replace={false}
                className={placeLinkClass}
              >
                Go to the first post
              </Link>
            )}
            {later.hasMore && (
              <Link to="?at=newest" className={placeLinkClass}>
                Go to the newest replies
              </Link>
            )}
          </div>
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

        {!isLoading && !error && !thread && !threadHidden && (
          <EmptyState
            variant="unavailable"
            icon={<MessageSquare className="h-8 w-8 text-[var(--gold-400)]" aria-hidden="true" />}
            title="Thread not found"
            description="This thread may have been removed."
          />
        )}

        {!isLoading && !error && thread && linkedIsGone && (
          <p role="status" className="text-sm text-role-muted mb-4">
            That reply can&apos;t be shown.
          </p>
        )}

        {!isLoading && !error && (thread || threadHidden) && (
          <div ref={reloadRef} className="thread-reload">
            <ListReloadNotice
              testId="thread-reload"
              message={
                reread.failure &&
                `This list may be out of date. ${userMessageFor(reread.failure.error).message}`
              }
              failure={reread.failure?.count ?? 0}
              onRetry={async () => {
                const isRead = await reread.again();
                await shown();
                return isRead;
              }}
              placeRef={besideReload}
            />
          </div>
        )}

        {!isLoading && !error && threadHidden && (
          <p
            ref={hiddenNoteRef}
            className="text-sm text-role-muted mb-8"
            data-testid="hidden-thread-note"
            tabIndex={-1}
          >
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

        {!isLoading && !error && thread && (
          <ThreadMore direction="earlier" {...earlier} idsByPage={idsByPage} listRef={listRef} />
        )}

        {!isLoading && !error && posts.length > 0 && (
          <div
            ref={listRef}
            className={`space-y-3 ${later.hasMore ? 'mb-4' : 'mb-8'}`}
            data-testid="post-list"
          >
            {posts.map((post, idx) => (
              <PostCard
                key={post.id}
                post={post}
                isFirst={idx === 0 && !earlier.hasMore}
                canModerate={isSteward && post.author.id !== viewerId}
                canReport={
                  viewerId !== undefined && post.author.id !== viewerId && post.status !== 'held'
                }
                canBlock={canBlock(post)}
                onRemoved={onRemoved}
              />
            ))}
            {/* Said once for the page, not on every post (Equoria-z13w4). */}
            <PlayerSafetyUnavailableNotice active={posts.some(canBlock)} />
          </div>
        )}

        {!isLoading && !error && thread && (
          <ThreadMore direction="later" {...later} idsByPage={idsByPage} listRef={listRef} />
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
