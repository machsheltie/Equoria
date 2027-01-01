/**
 * Said at a "Show more" button when the page it was loading was dropped because the list
 * was read again (Equoria-ciene). Render it while the button is there: the live region has
 * to exist before its words do for a screen reader to say them.
 */
export function RefreshedListLine({ shown }: { shown: boolean }) {
  return (
    <p role="status" className={shown ? 'text-sm text-[var(--text-secondary)]' : 'sr-only'}>
      {shown ? 'The list was just refreshed. Press again for more.' : ''}
    </p>
  );
}
