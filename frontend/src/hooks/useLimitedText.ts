import { useRef, type ChangeEvent, type CompositionEvent } from 'react';
import { characterCount, limitTextInput, type Count } from '@/lib/utils/textLength';

type Field = HTMLInputElement | HTMLTextAreaElement;

/**
 * Props for a controlled text box that holds its text to `max` as the server counts it
 * (Equoria-usyx5). Spread them on the box beside its `value`.
 *
 * A word still being composed (Chinese, Japanese, Korean, accents) is left alone: its unfinished
 * letters may be longer than the word. The limit applies when the word is finished.
 */
export function useLimitedText(
  value: string,
  onText: (text: string) => void,
  max: number,
  count: Count = characterCount
) {
  const composing = useRef<{ field: Field; before: string } | null>(null);

  return {
    onChange: ({ target }: ChangeEvent<Field>) => {
      const unfinished = composing.current?.field === target;
      onText(unfinished ? target.value : limitTextInput(target, value, max, count));
    },
    onCompositionStart: ({ currentTarget }: CompositionEvent<Field>) => {
      composing.current = { field: currentTarget, before: currentTarget.value };
    },
    onCompositionEnd: ({ currentTarget }: CompositionEvent<Field>) => {
      const before = composing.current?.before ?? value;
      composing.current = null;
      onText(limitTextInput(currentTarget, before, max, count));
    },
  };
}
