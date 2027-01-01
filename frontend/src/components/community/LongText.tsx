/**
 * LongText: a player's post or message, whole when it is short (Equoria-55eo6, Q-DESK-1274). A
 * long one shows its start and "See more", which opens all of it in place.
 *
 * Opening puts the keyboard's place on the first new words, so a screen reader goes on reading
 * from there and the next Tab reaches "See less" below the text.
 */

import React, { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { focusInView } from '@/lib/focusInView';
import { lengthOfStart, lengthThatFits } from '@/lib/utils/textStart';

/** A text up to this size has no button: nobody should press it for two more words. */
const shownWhole = { characters: 1000, lines: 15 };
const shownStart = { characters: 700, lines: 10 };

export interface LongTextProps {
  text: string;
  /** What a screen reader hears after "See more of this". */
  what: 'post' | 'message';
  /** Of the paragraph. */
  className?: string;
}

// memo: the thread page draws its posts again at every key typed in the reply box.
export const LongText = memo(function LongText({ text, what, className = '' }: LongTextProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const pressed = useRef(false);
  const textRef = useRef<HTMLParagraphElement>(null);
  const restRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const startLength = useMemo(
    () =>
      lengthThatFits(text, shownWhole.characters, shownWhole.lines) === text.length
        ? text.length
        : lengthOfStart(text, shownStart.characters, shownStart.lines),
    [text]
  );

  useLayoutEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    if (open) {
      restRef.current?.focus({ preventScroll: true });
    } else {
      // The button was below the whole text. jsdom has no scrollIntoView.
      textRef.current?.scrollIntoView?.({ block: 'nearest' });
      focusInView(buttonRef.current);
    }
  }, [open]);

  const isLong = startLength < text.length;
  const start = text.slice(0, startLength);
  const label = open ? 'See less' : 'See more';

  return (
    <>
      <p ref={textRef} id={id} className={`whitespace-pre-wrap break-words ${className}`}>
        {isLong && !open ? `${start}…` : start}
        {isLong && open && (
          <span ref={restRef} tabIndex={-1} className="outline-none">
            {text.slice(startLength)}
          </span>
        )}
      </p>
      {isLong && (
        <Button
          ref={buttonRef}
          type="button"
          variant="link"
          className="px-0"
          aria-label={`${label} of this ${what}`}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            pressed.current = true;
            setOpen(!open);
          }}
        >
          {label}
        </Button>
      )}
    </>
  );
});
