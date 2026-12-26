/**
 * The news of a hire, standing where the hired card stood, where the player is looking
 * (Equoria-00yz6), with the way back to the horse she came from (Equoria-hxt2t). Screen
 * readers hear the list's status line instead, so the words are hidden from them; the link
 * is not.
 */

import React from 'react';
import BackToHorse from './BackToHorse';
import type { HorseToReturnTo } from '@/hooks/useCameFromHorse';
import '@/styles/returningStaff.css';

interface StaffJoinedSlipProps {
  name: string;
  /** "Joined your grooms." */
  words: string;
  backTo?: HorseToReturnTo;
}

const StaffJoinedSlip: React.FC<StaffJoinedSlipProps> = ({ name, words, backTo }) => {
  const news = (
    <>
      <p className="returning-staff__joined-name">{name}</p>
      <p>{words}</p>
    </>
  );
  if (!backTo) {
    return (
      <div
        className="returning-staff__joined-slip"
        data-testid="staff-joined-slip"
        aria-hidden="true"
      >
        {news}
      </div>
    );
  }
  return (
    <div className="returning-staff__joined-slip" data-testid="staff-joined-slip">
      <div aria-hidden="true">{news}</div>
      <BackToHorse horse={backTo} />
    </div>
  );
};

export default StaffJoinedSlip;
