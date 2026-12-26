/**
 * Friend news rows (Equoria-korit.2): another player asked to be friends (`friendRequest`), or
 * said yes (`friendAccepted`). Nothing arrives for a no. A request may be gone by the time its
 * notice is read, so that line does not promise it is still there.
 */

import React from 'react';
import { Link } from 'react-router';
import type { GameNotification } from '@/lib/api-client';
import { GameNotifShell } from './GameNotifShell';
import '@/styles/friends.css';

export const FriendNewsRow: React.FC<{ notif: GameNotification }> = ({ notif }) => {
  const sent = notif.payload?.username;
  const username = typeof sent === 'string' && sent.trim() !== '' ? sent : null;
  let title = `${username ?? 'A player'} asked to be friends`;
  let line = 'If it is still waiting, you can answer it on the Player Search page.';
  if (notif.type === 'friendAccepted') {
    title = username ? `You and ${username} are friends` : 'You have a new friend';
    line = `${username ?? 'Their name'} is on your friends list now.`;
  }
  return (
    <GameNotifShell
      notif={notif}
      iconBg="friend-notice__icon"
      emoji="🤝"
      badgeLabel="Friends"
      badgeVariant="default"
      title={
        <Link to="/players" className="friend-notice__link">
          {title}
        </Link>
      }
      body={<p>{line}</p>}
    />
  );
};
