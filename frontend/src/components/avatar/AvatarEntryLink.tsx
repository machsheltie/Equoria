/**
 * AvatarEntryLink (Equoria-e31ko.1; design draft U-05, D-13): the way to the dressing
 * room. Shown only once the catalog is ready; before then it renders nothing at all.
 */

import { Link } from 'react-router';
import { useAvatarCatalog } from '@/hooks/api/useAvatar';
import '@/styles/avatar.css';

export function AvatarEntryLink() {
  const { data } = useAvatarCatalog();
  if (!data || data.ready !== true) return null;
  return (
    <Link to="/avatar" className="avatar-entry-link">
      Dress your rider
    </Link>
  );
}

export default AvatarEntryLink;
