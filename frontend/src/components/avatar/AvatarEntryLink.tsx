/**
 * AvatarEntryLink (Equoria-e31ko.1; design draft U-05, D-13): the way to the dressing
 * room. Shown only once the room is open; before then it renders nothing at all.
 */

import { Link } from 'react-router';
import { useAvatarOpen } from '@/hooks/api/useAvatar';
import '@/styles/avatar.css';

export function AvatarEntryLink() {
  if (!useAvatarOpen()) return null;
  return (
    <Link to="/avatar" className="avatar-entry-link">
      Dress your rider
    </Link>
  );
}

export default AvatarEntryLink;
