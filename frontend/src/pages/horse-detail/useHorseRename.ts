/**
 * useHorseRename: naming a horse on her own page (Equoria-4fnro). Moved out of
 * HorseProfileCard unchanged (Equoria-mz0at.12), so the card and the stall's
 * nameplate share one copy of the rule, the refusals and the focus return.
 */

import React from 'react';
import { useRenameHorse } from '@/hooks/api/useHorses';
import {
  horseNameMaxLength,
  horseNameRejection,
  horseNameRejectionCopy,
} from '@/lib/horseNamePolicy';
import { userMessageFor } from '@/lib/http/userMessage';

interface HorseRenameOptions {
  horseId: number;
  currentName: string;
  isEditing: boolean;
  editName: string;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onChangeEditName: (value: string) => void;
  refetch: () => void;
}

export interface HorseRename {
  isEditing: boolean;
  editName: string;
  /** Why the name was refused, in words for the player; null when it was not. */
  error: string | null;
  isSaving: boolean;
  /** The player's own count, so she is never surprised by the cap. */
  charactersLeft: number;
  /** Goes on the button that opens the form, so focus can return to it. */
  pencilRef: React.RefObject<HTMLButtonElement | null>;
  start: () => void;
  cancel: () => void;
  change: (value: string) => void;
  submit: (event: React.FormEvent) => void;
}

export function useHorseRename({
  horseId,
  currentName,
  isEditing,
  editName,
  onStartEdit,
  onCancelEdit,
  onChangeEditName,
  refetch,
}: HorseRenameOptions): HorseRename {
  const renameHorseMutation = useRenameHorse();
  const [error, setError] = React.useState<string | null>(null);

  // Focus goes back to the pencil when the form closes, whether she saved or
  // cancelled. The pencil unmounts while editing, so this restores focus on the
  // render where it comes back; without it a keyboard user is dropped at the
  // top of the document after naming her horse (DECISIONS.md §10: focus
  // restoration is part of the accessibility floor, not a dialog-only courtesy).
  const pencilRef = React.useRef<HTMLButtonElement>(null);
  const wasEditing = React.useRef(false);
  React.useEffect(() => {
    if (wasEditing.current && !isEditing) {
      pencilRef.current?.focus();
    }
    wasEditing.current = isEditing;
  }, [isEditing]);

  const start = () => {
    setError(null);
    onStartEdit();
  };

  const cancel = () => {
    setError(null);
    onCancelEdit();
  };

  const change = (value: string) => {
    setError(null);
    onChangeEditName(value);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const submitted = editName.trim();

    if (submitted === currentName) {
      cancel();
      return;
    }

    // The same rule the server enforces, said here so she reads it beside the
    // field instead of after a round trip. The server still decides.
    const rejection = horseNameRejection(submitted);
    if (rejection !== null) {
      setError(horseNameRejectionCopy(rejection, submitted));
      return;
    }

    setError(null);
    renameHorseMutation.mutate(
      { horseId, name: submitted },
      {
        onSuccess: () => {
          // Surface-owned feedback: the header re-renders carrying her name.
          cancel();
          refetch();
        },
        onError: (err) => {
          // A 400 here is the name rule (the only thing this endpoint validates),
          // so say the rule; anything else goes through the shared taxonomy. A
          // raw server string is never rendered.
          setError(
            err?.statusCode === 400
              ? `That name was not accepted. A horse name can be up to ${horseNameMaxLength} characters and cannot contain "<".`
              : userMessageFor(err).message
          );
        },
      }
    );
  };

  return {
    isEditing,
    editName,
    error,
    isSaving: renameHorseMutation.isPending,
    charactersLeft: horseNameMaxLength - editName.length,
    pencilRef,
    start,
    cancel,
    change,
    submit,
  };
}
