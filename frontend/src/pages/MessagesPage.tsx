/**
 * MessagesPage — Player Inbox / Messages (Epic 11 — Story 11-7)
 *
 * Two-tab inbox:
 *   Inbox — received messages with read/unread state
 *   Sent  — sent messages
 *   Notifications — game notifications (stat gains, foal births, …)
 *
 * Wired to live API in Epic 19B-2:
 *   - useInbox() / useSentMessages() read live backend message data
 *   - useUnreadCount() drives the header badge
 *   - Loading skeleton and empty states included
 *
 * Decomposed under Equoria-w2kyx: the sub-components (ComposeModal,
 * MessageRow, MessageDetailPanel, GameNotifRow) and constants/helpers live
 * under `pages/messages/`. This file is now the thin container — tab state,
 * the live queries, and the list/tab rendering.
 *
 * Migrated to the canonical design system (Equoria-o5hub community lane):
 * PageContainer(content) + PageHeader (Compose in the actions slot),
 * Skeleton loading rows, EmptyState empties, ONE semantic role treatment
 * for unread-count badges (info role — shared by inbox + notifications).
 */

import React, { useState, useEffect, useRef } from 'react';
import { Mail, Send, PlusCircle, Bell } from 'lucide-react';
import PageHeader from '@/components/layout/PageHeader';
import { PageContainer } from '@/components/layout/PageContainer';
import { Surface } from '@/components/ui/Surface';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/game';
import { Skeleton, ErrorState, InlineError } from '@/components/ui/state';
import EmptyState from '@/components/ui/EmptyState';
import { userMessageFor } from '@/lib/http/userMessage';
import { useInbox, useSentMessages, useUnreadCount } from '@/hooks/api/useMessages';
import { RefreshedListLine } from '@/components/common/RefreshedListLine';
import { useShowMore } from '@/hooks/useShowMore';
import {
  useGameNotifications,
  useMarkGameNotificationsRead,
} from '@/hooks/api/useGameNotifications';
import type { GameNotification } from '@/lib/api-client';
import { type MessageTab } from './messages/constants';
import { ComposeModal } from './messages/ComposeModal';
import { MessageRow } from './messages/MessageRow';
import { GameNotifRow } from './messages/GameNotifRow';

/**
 * Unread-count badge — the ONE semantic role treatment for unread indicators
 * across the messaging family (handoff §10): info role tokens, pill shape.
 */
const UnreadCountBadge: React.FC<{ count: number }> = ({ count }) => (
  <span className="text-[10px] font-bold bg-[var(--role-info-bg)] text-[var(--role-info-text)] border border-[var(--role-info-border)] rounded-full px-1.5 py-0.5 min-w-[18px] text-center">
    {count}
  </span>
);

/** Shared loading skeleton for message/notification lists. */
const ListSkeleton: React.FC = () => (
  <div className="space-y-2" role="status" aria-label="Loading messages">
    {[1, 2, 3].map((i) => (
      <Surface key={i} variant="panel">
        <div className="flex gap-3">
          <Skeleton.Circle size={32} />
          <div className="flex-1 space-y-2">
            <Skeleton.Line className="w-1/3" />
            <Skeleton.Line className="w-2/3" />
          </div>
        </div>
      </Surface>
    ))}
  </div>
);

const MessagesPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MessageTab>('inbox');
  const [composeOpen, setComposeOpen] = useState(false);
  const [selectedMessageId, setSelectedMessageId] = useState<number | null>(null);

  const {
    data: inboxData,
    isLoading: inboxLoading,
    isError: inboxError,
    error: inboxErrorObj,
    refetch: refetchInbox,
    hasNextPage: inboxHasOlder,
    fetchNextPage: fetchInboxOlder,
    isFetchingNextPage: inboxFetchingOlder,
    isFetchNextPageError: inboxOlderFailed,
  } = useInbox();
  const {
    data: sentData,
    isLoading: sentLoading,
    isError: sentError,
    error: sentErrorObj,
    refetch: refetchSent,
    hasNextPage: sentHasOlder,
    fetchNextPage: fetchSentOlder,
    isFetchingNextPage: sentFetchingOlder,
    isFetchNextPageError: sentOlderFailed,
  } = useSentMessages();
  const { data: unreadData } = useUnreadCount();
  const {
    data: gameNotifsData,
    isLoading: gameNotifsLoading,
    isError: gameNotifsError,
    error: gameNotifsErrorObj,
    refetch: refetchGameNotifs,
  } = useGameNotifications();
  const markGameRead = useMarkGameNotificationsRead();
  const { mutate: markGameReadMutate } = markGameRead;

  const inboxMessages = inboxData?.messages ?? [];
  const sentMessages = sentData?.messages ?? [];
  const unreadCount = unreadData?.count ?? 0;
  const gameNotifications: GameNotification[] = gameNotifsData?.notifications ?? [];
  const gameUnreadCount = gameNotifsData?.unreadCount ?? 0;

  const messages = activeTab === 'inbox' ? inboxMessages : sentMessages;
  const isLoading = activeTab === 'inbox' ? inboxLoading : sentLoading;
  // Per-tab error state (doctrine §1: one query's failure must not blank/falsify
  // the others). The active inbox/sent query's error drives the shared body.
  const isError = activeTab === 'inbox' ? inboxError : sentError;
  const errorObj = activeTab === 'inbox' ? inboxErrorObj : sentErrorObj;
  const refetch = activeTab === 'inbox' ? refetchInbox : refetchSent;
  // Older pages (Equoria-19gtz): the active box's cursor drives "Show older".
  const hasOlder = activeTab === 'inbox' ? inboxHasOlder : sentHasOlder;
  const fetchOlder = activeTab === 'inbox' ? fetchInboxOlder : fetchSentOlder;
  const fetchingOlder = activeTab === 'inbox' ? inboxFetchingOlder : sentFetchingOlder;
  const olderFailed = activeTab === 'inbox' ? inboxOlderFailed : sentOlderFailed;

  // Each row's own button, not "Show older" below them.
  const listRef = useRef<HTMLDivElement>(null);
  const [showMore, olderDropped] = useShowMore(
    listRef,
    ':scope > [data-testid] > button',
    (activeTab === 'inbox' ? inboxData : sentData)?.idsByPage ?? []
  );

  const handleSelectMessage = (id: number) => {
    setSelectedMessageId((prev) => (prev === id ? null : id));
  };

  const handleCloseDetail = () => setSelectedMessageId(null);

  useEffect(() => {
    if (activeTab === 'notifications' && gameUnreadCount > 0) {
      markGameReadMutate();
    }
  }, [activeTab, gameUnreadCount, markGameReadMutate]);

  // Shared inbox/sent panel body. `messages` / `isLoading` are derived from
  // activeTab above, and Radix only mounts the active TabsContent, so the
  // active tab's data is what renders.
  // Map the caught error to user-safe copy (§3) — computed unconditionally
  // (pure), only rendered in the isError branch.
  const messagesErrorCopy = userMessageFor(errorObj);
  const messagesBody = isLoading ? (
    <ListSkeleton />
  ) : isError && !olderFailed ? (
    // A failed OLDER page keeps the rows on screen and reports at its own button
    // (Equoria-19gtz, same rule as the Bank ledger, Equoria-eazaw).
    // ERROR before EMPTY (doctrine §1): a failed inbox/sent fetch must never
    // fall through to "Your inbox is empty" — that is a lie about system state.
    <ErrorState
      title={messagesErrorCopy.title}
      message={messagesErrorCopy.message}
      retry={
        messagesErrorCopy.retryable ? { label: 'Try Again', onClick: () => refetch() } : undefined
      }
    />
  ) : messages.length === 0 ? (
    <div data-testid="empty-messages">
      <EmptyState
        variant="first-use"
        icon={<Mail className="h-8 w-8 text-[var(--gold-400)]" aria-hidden="true" />}
        title={activeTab === 'inbox' ? 'Your inbox is empty' : 'No sent messages'}
        description={
          activeTab === 'inbox'
            ? 'Messages from other players will appear here.'
            : 'Messages you send will appear here.'
        }
      />
    </div>
  ) : (
    <div className="space-y-2" ref={listRef}>
      {messages.map((message) => (
        <MessageRow
          key={message.id}
          message={message}
          isInbox={activeTab === 'inbox'}
          isSelected={selectedMessageId === message.id}
          onSelect={handleSelectMessage}
        />
      ))}
      {hasOlder && (
        <div className="flex flex-col items-start gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={(event) => showMore(event.currentTarget, fetchOlder())}
            pending={fetchingOlder}
            // The keyboard stays here while it loads and if it fails (Equoria-r4j5y).
            keepFocusWhilePending
            data-testid="older-messages-button"
          >
            Show older
          </Button>
          <RefreshedListLine shown={olderDropped} />
          {olderFailed && (
            <InlineError
              message={`We couldn't load older messages. ${messagesErrorCopy.message}`}
            />
          )}
        </div>
      )}
    </div>
  );

  const notificationsErrorCopy = userMessageFor(gameNotifsErrorObj);
  const notificationsBody = gameNotifsLoading ? (
    <ListSkeleton />
  ) : gameNotifsError ? (
    // ERROR before EMPTY (doctrine §1): a failed notifications fetch must never
    // render "No game notifications yet".
    <ErrorState
      title={notificationsErrorCopy.title}
      message={notificationsErrorCopy.message}
      retry={
        notificationsErrorCopy.retryable
          ? { label: 'Try Again', onClick: () => refetchGameNotifs() }
          : undefined
      }
    />
  ) : gameNotifications.length === 0 ? (
    <div data-testid="empty-notifications">
      <EmptyState
        variant="first-use"
        icon={<Bell className="h-8 w-8 text-[var(--gold-400)]" aria-hidden="true" />}
        title="No game notifications yet"
        description="Show results, sales and news about your horses, staff and clubs will appear here."
      />
    </div>
  ) : (
    <div className="space-y-2">
      {gameNotifications.map((notif) => (
        <GameNotifRow key={notif.id} notif={notif} />
      ))}
    </div>
  );

  return (
    <div className="min-h-screen">
      <PageContainer variant="content" padded={false} className="pb-8">
        <PageHeader
          title="Messages"
          subtitle={
            unreadCount > 0
              ? `${unreadCount} unread message${unreadCount !== 1 ? 's' : ''}`
              : 'All caught up'
          }
          icon={<Mail className="w-5 h-5 text-[var(--gold-400)]" aria-hidden="true" />}
          actions={
            <Button
              type="button"
              onClick={() => setComposeOpen(true)}
              title="Compose a new message"
              data-testid="compose-button"
            >
              <PlusCircle className="w-4 h-4" />
              Compose
            </Button>
          }
          className="mb-6"
        />

        {/* Compose Modal */}
        {composeOpen && <ComposeModal onClose={() => setComposeOpen(false)} />}

        {/* Tab Navigation + Content — CanonicalTabs underline variant (Equoria-o5hub.11) */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => {
            setActiveTab(v as MessageTab);
            handleCloseDetail();
          }}
        >
          <TabsList aria-label="Message folders" data-testid="message-tabs">
            <TabsTrigger value="inbox" className="gap-2" data-testid="tab-inbox">
              <Mail className="w-4 h-4" />
              Inbox
              {unreadCount > 0 && <UnreadCountBadge count={unreadCount} />}
            </TabsTrigger>
            <TabsTrigger value="sent" className="gap-2" data-testid="tab-sent">
              <Send className="w-4 h-4" />
              Sent
            </TabsTrigger>
            <TabsTrigger value="notifications" className="gap-2" data-testid="tab-notifications">
              <Bell className="w-4 h-4" />
              Notifications
              {gameUnreadCount > 0 && <UnreadCountBadge count={gameUnreadCount} />}
            </TabsTrigger>
          </TabsList>

          {/* Message / Notification List — only the active panel mounts, so the
              shared data-testid="message-list" is unique in the DOM. */}
          <TabsContent value="inbox" data-testid="message-list">
            {messagesBody}
          </TabsContent>
          <TabsContent value="sent" data-testid="message-list">
            {messagesBody}
          </TabsContent>
          <TabsContent value="notifications" data-testid="message-list">
            {notificationsBody}
          </TabsContent>
        </Tabs>

        {/* Info Panel */}
        <Surface variant="panel" className="mt-10 text-sm text-role-muted">
          <h3 className="font-semibold text-role-primary mb-2">About Messages</h3>
          <ul className="space-y-1 list-disc list-inside">
            <li>Send direct messages to other community members</li>
            <li>System messages are sent automatically for competition results and events</li>
            <li>Visit the Message Board to post publicly in community sections</li>
          </ul>
        </Surface>
      </PageContainer>
    </div>
  );
};

export default MessagesPage;
