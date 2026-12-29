/**
 * The Sale Catalog's window: a title, Close, and what is in it (Equoria-aqxv4.6). Escape,
 * Back and Close shut only the front one, and the keyboard returns to where it was.
 */
import { useRef, type ReactNode } from 'react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog';
import './saleCatalog.css';
import './ringPanel.css';

interface CatalogWindowProps {
  title: string;
  onClose: () => void;
  isWide?: boolean;
  children: ReactNode;
}

/** Open for as long as it is drawn. */
export function CatalogWindow({ title, onClose, isWide = false, children }: CatalogWindowProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogPortal>
        <DialogOverlay className="catalog-refine__shade" />
        <DialogContent
          className={isWide ? 'catalog-refine catalog-refine--wide' : 'catalog-refine'}
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            heading.current?.focus();
          }}
        >
          <div className="catalog-refine__top">
            <DialogTitle ref={heading} className="catalog-refine__title" tabIndex={-1}>
              {title}
            </DialogTitle>
            <DialogClose className="catalog-refine__close" aria-label="Close">
              Close <span aria-hidden="true">×</span>
            </DialogClose>
          </div>
          {children}
        </DialogContent>
      </DialogPortal>
    </Dialog>
  );
}
