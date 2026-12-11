/**
 * CrestEntryLink (Equoria-e31ko.2; design draft CF-14, CD-14): the way to the crest
 * workshop. Shown only once the catalog is ready; before then it renders nothing at all.
 */

import { Link } from 'react-router';
import { useCrestCatalog } from '@/hooks/api/useCrest';
import '@/styles/crest.css';

export function CrestEntryLink() {
  const { data } = useCrestCatalog();
  if (!data || data.ready !== true) return null;
  return (
    <Link to="/profile/crest" className="crest-entry-link">
      Change your colors
    </Link>
  );
}

export default CrestEntryLink;
