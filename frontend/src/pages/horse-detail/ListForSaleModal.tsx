/**
 * ListForSaleModal — dialog that takes a price input and lists the
 * horse on the player marketplace.
 * Equoria-kdduk: extracted from HorseDetailPage.tsx.
 *
 * Design-system migration (Equoria-o5hub.20 / DECISIONS.md §8): the
 * page-local `fixed inset-0` overlay is replaced by the canonical
 * GameDialog (Radix-backed focus trap / Escape / scroll-lock). The price
 * field and buttons take the horse page's shared look (Equoria-mz0at.10);
 * close is prevented while the list mutation is pending (pending-close
 * rule, handoff §6.6).
 */

import React, { useId, useRef, useState } from 'react';
import { InlineError } from '@/components/ui/state';
import { actionMessageFor, listHorseRefused } from '@/lib/http/actionMessage';
import {
  GameDialog,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
  GameDialogDescription,
} from '@/components/ui/game';
import { useListHorse } from '@/hooks/api/useMarketplace';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import BusyStatus from '@/components/common/BusyStatus';
import { ignoreHeldEnter } from '@/lib/utils/ignoreHeldEnter';
import '@/styles/horsePage.css';
import '@/styles/horseTackRoom.css';

interface ListForSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  horseId: number;
  horseName: string;
  onSuccess: () => void;
}

const ListForSaleModal: React.FC<ListForSaleModalProps> = ({
  isOpen,
  onClose,
  horseId,
  horseName,
  onSuccess,
}) => {
  const priceId = useId();
  const [listPrice, setListPrice] = useState('');
  const listHorseMutation = useListHorse();
  // After a no the keyboard goes to the price, to put it right; after a yes the window closes
  // and hands it back to what opened it (Equoria-r4j5y).
  const priceField = useRef<HTMLInputElement>(null);
  const focus = useReturnFocus(listHorseMutation.isPending, priceField);

  const handleClose = () => {
    setListPrice('');
    listHorseMutation.reset();
    onClose();
  };

  // Render nothing while closed (parity with the pre-migration overlay).
  if (!isOpen) return null;

  return (
    <GameDialog
      open={isOpen}
      onOpenChange={(open) => {
        // Pending-close prevention: ignore close requests while listing.
        if (!open && !listHorseMutation.isPending) handleClose();
      }}
    >
      <GameDialogContent size="sm" className="tack-dialog" data-testid="list-for-sale-modal">
        <GameDialogHeader className="tack-dialog__header">
          <GameDialogTitle className="tack-dialog__title">List for Sale</GameDialogTitle>
          <GameDialogDescription className="tack-dialog__description">
            Set a price for <span className="tack-dialog__name">{horseName}</span>. Other players
            will be able to purchase this horse.
          </GameDialogDescription>
        </GameDialogHeader>

        <div className="tack-dialog__body">
          <label htmlFor={priceId} className="horse-page-label">
            Price (EQ)
          </label>
          <input
            ref={priceField}
            id={priceId}
            className="horse-page-field"
            type="number"
            min={100}
            max={9999999}
            value={listPrice}
            onChange={(e) => setListPrice(e.target.value)}
            placeholder="Min 100 — Max 9,999,999"
          />
          <div className="horse-page-actions tack-dialog__actions">
            <button
              type="button"
              className="horse-page-button horse-page-button--quiet"
              onClick={handleClose}
              disabled={listHorseMutation.isPending}
            >
              Cancel
            </button>
            <button
              type="button"
              className="horse-page-button horse-page-button--primary"
              disabled={listHorseMutation.isPending || !listPrice || Number(listPrice) < 100}
              aria-busy={listHorseMutation.isPending || undefined}
              onClick={(event) => {
                if (listHorseMutation.isRunning()) return;
                focus.pressed(event.currentTarget);
                listHorseMutation.mutate(
                  { horseId, price: Number(listPrice) },
                  {
                    onSuccess: () => {
                      setListPrice('');
                      onClose();
                      onSuccess();
                    },
                    onError: focus.refused,
                  }
                );
              }}
              onKeyDown={ignoreHeldEnter}
            >
              {listHorseMutation.isPending ? 'Listing…' : 'Confirm'}
            </button>
            <BusyStatus busy={listHorseMutation.isPending} words="Listing your horse…" />
          </div>
          {/* A refused listing says why at the button (owner ruling 2026-10-28, q161). */}
          {listHorseMutation.isError && (
            <div className="tack-room__refusal">
              <InlineError message={actionMessageFor(listHorseMutation.error, listHorseRefused)} />
            </div>
          )}
        </div>
      </GameDialogContent>
    </GameDialog>
  );
};

export default ListForSaleModal;
