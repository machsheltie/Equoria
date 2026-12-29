/**
 * A text box whose words reach the search when the typing pauses, on Enter, or when
 * the player leaves the box (Equoria-aqxv4.5).
 *
 * The box follows the search when something else changes it (Clear, another choice),
 * and never when the change is its own: letters typed since then would be lost.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

const typingPauseMs = 300;

export function useTypedFilter(committed: string, onCommit: (text: string) => void) {
  const [text, setText] = useState(committed);
  const [seen, setSeen] = useState(committed);
  const [sent, setSent] = useState(committed);
  if (committed !== seen) {
    setSeen(committed);
    setSent(committed);
    if (committed !== sent) setText(committed);
  }

  const latest = useRef(onCommit);
  useEffect(() => {
    latest.current = onCommit;
  });

  const typed = text.trim();
  const isWaiting = typed !== committed;
  const commit = () => {
    if (!isWaiting) return;
    setSent(typed);
    latest.current(typed);
  };
  useEffect(() => {
    if (!isWaiting) return undefined;
    const timer = window.setTimeout(() => {
      setSent(typed);
      latest.current(typed);
    }, typingPauseMs);
    return () => window.clearTimeout(timer);
  }, [typed, isWaiting]);

  return {
    value: text,
    setText,
    onBlur: commit,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter') commit();
    },
  };
}
