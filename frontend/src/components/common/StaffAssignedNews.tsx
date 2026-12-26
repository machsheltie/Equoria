/**
 * "Now trains Comet. Back to Comet", beside the staff member it is about (Equoria-hxt2t).
 * Keep it mounted and pass `words: null` when there is no news, so that a screen reader
 * hears the news arrive.
 */

import React, { useEffect, useRef } from 'react';
import BackToHorse from './BackToHorse';
import type { HorseToReturnTo } from '@/hooks/useCameFromHorse';
import '@/styles/returningStaff.css';

interface StaffAssignedNewsProps {
  words: string | null;
  backTo?: HorseToReturnTo;
  className?: string;
}

const StaffAssignedNews: React.FC<StaffAssignedNewsProps> = ({ words, backTo, className }) => {
  const newsRef = useRef<HTMLParagraphElement>(null);
  // The window or button that had the keyboard's place may be gone: the news takes it then.
  useEffect(() => {
    if (words && document.activeElement === document.body) newsRef.current?.focus();
  }, [words]);

  return (
    <div className={words ? `staff-news ${className ?? ''}`.trim() : undefined}>
      <p ref={newsRef} role="status" tabIndex={-1} className="staff-news__words">
        {words}
      </p>
      {words && backTo && <BackToHorse horse={backTo} />}
    </div>
  );
};

export default StaffAssignedNews;
