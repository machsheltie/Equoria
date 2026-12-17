/**
 * The shared row shell for game notifications (extracted from GameNotifRow so the
 * per-type renderers can live in their own files): unread dot, avatar, badge,
 * title, timestamp and body, the same for every type.
 */

import React from 'react';
import { Circle, CheckCircle2, Clock } from 'lucide-react';
import { Surface } from '@/components/ui/Surface';
import { type GameBadgeProps, GameBadge } from '@/components/ui/game';
import type { GameNotification } from '@/lib/api-client';
import { relativeTime } from './constants';

// Row shell shared across notification renderers — keeps unread dot, layout,
// and timestamp consistent so dispatch only varies the icon/label/body.
export const GameNotifShell: React.FC<{
  notif: GameNotification;
  iconBg: string;
  emoji: string;
  /** An authored icon drawn in place of the emoji (the breeding star, q110). */
  icon?: React.ReactNode;
  badgeLabel: string;
  badgeVariant: GameBadgeProps['variant'];
  title: React.ReactNode;
  body: React.ReactNode;
}> = ({ notif, iconBg, emoji, icon, badgeLabel, badgeVariant, title, body }) => (
  <Surface
    variant="panel"
    className={!notif.isRead ? 'border-[var(--role-info-border)]' : undefined}
    data-testid={`game-notif-${notif.id}`}
    data-notif-type={notif.type}
  >
    <div className="flex items-start gap-3">
      <div className="flex-shrink-0 mt-1">
        {!notif.isRead ? (
          <Circle className="w-2 h-2 fill-[var(--status-info)] text-[var(--status-info)]" />
        ) : (
          <CheckCircle2 className="w-4 h-4 text-role-disabled" />
        )}
      </div>

      <div
        className={`flex-shrink-0 w-8 h-8 rounded-full ${iconBg} flex items-center justify-center border border-[var(--glass-border)]`}
        aria-hidden="true"
      >
        {icon ?? <span className="text-xs">{emoji}</span>}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2 mb-0.5">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span
              className={`text-sm font-semibold break-words min-w-0 ${
                !notif.isRead ? 'text-role-primary' : 'text-role-secondary'
              }`}
            >
              {title}
            </span>
            <GameBadge variant={badgeVariant} className="text-[10px]">
              {badgeLabel}
            </GameBadge>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-role-muted flex-shrink-0">
            <Clock className="w-3 h-3" aria-hidden="true" />
            {relativeTime(notif.createdAt)}
          </div>
        </div>
        <div className="text-sm text-role-secondary break-words">{body}</div>
      </div>
    </div>
  </Surface>
);
