/**
 * TemperamentReferenceModal
 *
 * Equoria-876o — frontend consumer for GET /api/v1/horses/temperament-definitions.
 * Renders all 12 temperaments with their descriptions so players can learn what
 * each temperament means. Owner rulings Q-DESK-505 and Q-DESK-546 A (2026-12-09,
 * Equoria-07ymp): a groom's fit shows only once the groom's stars reveal it, and
 * this guide has no groom, so it names no groom personality. Old contract: a
 * 'Best with grooms: gentle, patient' line under each description. Owner ruling
 * 2026-10-21: temperaments have no training or ridden/conformation modifiers,
 * so those rows were removed. Owner ruling 2026-10-29 (q291, Equoria-9kakx):
 * each temperament is described on its own, with no breed hints.
 *
 * Triggered from the HorseDetailPage temperament line (Equoria-8k7k).
 *
 * Design-system migration (Equoria-o5hub.20 / DECISIONS.md §8): the
 * page-local overlay is replaced by the canonical GameDialog (it supplies
 * Escape close / focus trap / scroll lock). Inside it the twelve are a ruled
 * list on the horse page's shared look (Equoria-mz0at.6), not a stack of cards.
 */

import { userMessageFor } from '@/lib/http/userMessage';
import { AlertCircle } from 'lucide-react';
import { useTemperamentDefinitions } from '@/hooks/api/useTemperamentDefinitions';
import {
  GameDialog,
  GameDialogBody,
  GameDialogContent,
  GameDialogHeader,
  GameDialogTitle,
} from '@/components/ui/game';
import '@/styles/horsePage.css';
import '@/styles/horseCare.css';

export interface TemperamentReferenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  highlightTemperament?: string | null;
}

const TemperamentReferenceModal = ({
  isOpen,
  onClose,
  highlightTemperament,
}: TemperamentReferenceModalProps) => {
  const { data, isLoading, error } = useTemperamentDefinitions(isOpen);

  return (
    <GameDialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <GameDialogContent size="lg" data-testid="temperament-reference-modal">
        <GameDialogHeader>
          <GameDialogTitle id="temperament-reference-title">Temperament Reference</GameDialogTitle>
        </GameDialogHeader>

        <GameDialogBody className="horse-temperaments">
          {isLoading && (
            <div data-testid="temperament-reference-loading">
              <p
                className="horse-page-loading"
                role="status"
                aria-label="Loading temperament reference"
              >
                Loading temperament reference…
              </p>
            </div>
          )}

          {error && (
            <div
              className="horse-page-notice horse-page-notice--danger"
              role="alert"
              data-testid="temperament-reference-error"
            >
              <AlertCircle className="horse-page-notice__mark" aria-hidden="true" />
              <div className="horse-page-notice__body">
                <p className="horse-page-notice__title">Failed to load temperament reference</p>
                <p className="horse-page-quiet">{userMessageFor(error).message}</p>
              </div>
            </div>
          )}

          {data && (
            <ul className="horse-temperaments__list" data-testid="temperament-reference-list">
              {data.definitions.map((def) => {
                const isHighlighted = highlightTemperament === def.name;
                return (
                  <li
                    key={def.name}
                    data-testid={`temperament-def-${def.name.toLowerCase()}`}
                    className={
                      isHighlighted
                        ? 'horse-temperaments__entry horse-temperaments__entry--own'
                        : 'horse-temperaments__entry'
                    }
                  >
                    <div className="horse-temperaments__name">
                      <h3 className="horse-page-subtitle">{def.name}</h3>
                      {isHighlighted && <span className="horse-temperaments__own">This horse</span>}
                    </div>
                    <p className="horse-page-text">{def.description}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </GameDialogBody>
      </GameDialogContent>
    </GameDialog>
  );
};

export default TemperamentReferenceModal;
