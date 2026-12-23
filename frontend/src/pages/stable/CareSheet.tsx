/**
 * CareSheet — Tonight's Care and the Almanac on screens too narrow to stand them
 * beside the horses (Equoria-7ho8q.6.7): the name plate's Fed pill opens it.
 * Escape, Back, its button and a press outside it close it, and focus goes back to
 * the pill (components/ui/dialog.tsx).
 *
 * No page uses it yet; Equoria-7ho8q.6.9 does.
 */
import React from 'react';
import { X } from 'lucide-react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { CareBoard, type CareSideProps } from './CareSide';
import { careSideMedia } from './stableArt';

/** It scrolls, so the rows do not depend on the screen's height. */
const sheetRowCount = 6;

export interface CareSheetProps extends CareSideProps {
  open: boolean;
  onClose: () => void;
}

export function CareSheet({ open, onClose, onSeeAll, ...care }: CareSheetProps) {
  const isBeside = useMediaQuery(careSideMedia);
  const title = React.useRef<HTMLHeadingElement>(null);
  // Turned or widened until the care side is there: the sheet has nothing to add.
  React.useEffect(() => {
    if (open && isBeside) onClose();
  }, [open, isBeside, onClose]);

  return (
    <Dialog open={open && !isBeside} onOpenChange={(next) => !next && onClose()}>
      <DialogPortal>
        <DialogOverlay className="care-sheet__shade" />
        <DialogContent
          className="care-sheet"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            title.current?.focus();
          }}
        >
          <CareBoard
            {...care}
            rowCount={sheetRowCount}
            onSeeAll={() => {
              onClose();
              onSeeAll();
            }}
            title={
              <div className="care-sheet__top">
                <DialogTitle ref={title} className="care-title" tabIndex={-1}>
                  Tonight&apos;s Care
                </DialogTitle>
                <DialogClose className="care-sheet__close" aria-label="Close">
                  <X aria-hidden="true" />
                </DialogClose>
              </div>
            }
          />
        </DialogContent>
      </DialogPortal>
    </Dialog>
  );
}
