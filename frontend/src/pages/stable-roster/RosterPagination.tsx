/**
 * The roster's page numbers, truncated for large page counts. Split out of
 * StableView unchanged (Equoria-7ho8q.4) to keep the page under the size limit.
 */
import { Button } from '@/components/ui/button';

interface RosterPaginationProps {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
}

export function RosterPagination({ page: safePage, totalPages, onPage }: RosterPaginationProps) {
  const pages: (number | 'ellipsis-start' | 'ellipsis-end')[] = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (safePage > 3) pages.push('ellipsis-start');
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    if (safePage < totalPages - 2) pages.push('ellipsis-end');
    pages.push(totalPages);
  }

  return (
    <div className="flex items-center justify-center gap-2 pt-2">
      {/* Pagination — canonical Button tiers (raw command buttons removed, D-08/D-09) */}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onPage(Math.max(1, safePage - 1))}
        disabled={safePage === 1}
      >
        Previous
      </Button>
      {pages.map((page) =>
        typeof page === 'string' ? (
          <span
            key={page}
            className="w-8 h-8 flex items-center justify-center text-xs text-[var(--text-muted)]"
          >
            ...
          </span>
        ) : (
          <Button
            key={page}
            type="button"
            variant={page === safePage ? 'outline' : 'ghost'}
            size="sm"
            onClick={() => onPage(page)}
            aria-current={page === safePage ? 'page' : undefined}
            className={
              page === safePage ? 'text-[var(--gold-primary)]' : 'text-[var(--text-muted)]'
            }
          >
            {page}
          </Button>
        )
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onPage(Math.min(totalPages, safePage + 1))}
        disabled={safePage === totalPages}
      >
        Next
      </Button>
    </div>
  );
}
