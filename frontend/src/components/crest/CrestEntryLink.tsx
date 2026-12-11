/**
 * CrestEntryLink (Equoria-e31ko.2; design draft CF-14, CD-14): the way to the crest
 * workshop. Shown once the catalog is ready; while it loads, and while the workshop is
 * known to be closed, it renders nothing at all. If the catalog cannot be read the
 * link stays (the link itself needs nothing from the catalog), and the workshop page
 * says what went wrong and offers a retry.
 */

import { Link } from 'react-router';
import { useCrestCatalog } from '@/hooks/api/useCrest';
import '@/styles/crest.css';

export function CrestEntryLink() {
  const { data, isError } = useCrestCatalog();
  if (!isError && (!data || data.ready !== true)) return null;
  return (
    <Link to="/profile/crest" className="crest-entry-link">
      Change your colors
    </Link>
  );
}

export default CrestEntryLink;
