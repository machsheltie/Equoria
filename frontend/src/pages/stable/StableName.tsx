/**
 * StableName — the name line of the stable's plate, named and renamed where it
 * stands (Equoria-erliz, owner ruling 2026-12-28: it never opens another page).
 *
 * The name rules and the save are the profile page's own; only the stable name
 * is sent, so nothing else about the player is touched.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { stableNameMaxLength } from '@/constants/profileTextLimits';
import { useUpdateProfile } from '@/hooks/useAuth';
import { useLimitedText } from '@/hooks/useLimitedText';
import { actionMessageFor, notSavedWords, saveStableNameRefused } from '@/lib/http/actionMessage';
import { stableNameCount } from '@/lib/utils/textLength';
import { stableNameSchema } from '@/lib/validation-schemas';

/** Long names step down in size instead of being cut. */
function nameLength(name: string) {
  if (name.length <= 18) return 'short';
  return name.length <= 26 ? 'long' : 'veryLong';
}

function QuillIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 20l1.2-4.4L16.4 4.4a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.4 18.8zM14.5 6.5l3 3" />
    </svg>
  );
}

function StableNameForm({ current, onDone }: { current: string; onDone: () => void }) {
  const { mutate, isPending, isError, error, reset } = useUpdateProfile();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(current);
  const [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  // A second press lands before the page knows the first is on its way.
  const isSending = useRef(false);
  const messageId = useId();
  const box = useLimitedText(
    draft,
    (text) => {
      setDraft(text);
      setProblem(null);
      if (isError) reset();
    },
    stableNameMaxLength,
    stableNameCount
  );

  const message =
    problem ??
    (isError
      ? `${notSavedWords('Your stable name', error)} ${actionMessageFor(error, saveStableNameRefused)}`
      : null);

  useEffect(() => {
    field.current?.select();
    field.current?.focus();
  }, []);

  // A press on Save takes the focus with it; a refusal hands it back.
  useEffect(() => {
    if (isError) field.current?.focus();
  }, [isError]);

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (isSending.current) return;
    const checked = stableNameSchema.safeParse(draft);
    if (!checked.success) {
      setProblem(checked.error.issues[0].message);
      return;
    }
    // As on the profile page, an empty field leaves the name as it was. After a save
    // that got no answer the server may hold another name than the plate's: then even
    // the plate's own name is sent.
    const name = checked.data;
    const isUnsure = queryClient.getQueryState(['profile'])?.isInvalidated;
    if (!name || (name === current && !isUnsure)) {
      onDone();
      return;
    }
    isSending.current = true;
    setProblem(null);
    mutate({ stableName: name }, { onSuccess: onDone, onError: () => (isSending.current = false) });
  };

  return (
    <form
      className="stable-plate__form"
      noValidate
      onSubmit={save}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        if (!isSending.current) onDone();
      }}
    >
      <input
        ref={field}
        className="stable-plate__field"
        type="text"
        name="stableName"
        aria-label="Stable name"
        aria-invalid={message ? true : undefined}
        aria-describedby={message ? messageId : undefined}
        placeholder="Stable name"
        autoComplete="off"
        readOnly={isPending}
        value={draft}
        {...box}
      />
      <span className="stable-plate__choices">
        <Button type="submit" size="sm" pending={isPending} keepFocusWhilePending>
          Save
        </Button>
        <Button type="button" size="sm" variant="secondary" disabled={isPending} onClick={onDone}>
          Cancel
        </Button>
      </span>
      {message && (
        <p id={messageId} className="stable-plate__refused" role="alert">
          {message}
        </p>
      )}
    </form>
  );
}

export function StableName({ stableName }: { stableName?: string | null }) {
  const [isEditing, setIsEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const ownName = stableName?.trim() ?? '';
  const name = ownName || 'My Stable';

  // Leaving the field puts the focus back on what opened it.
  useEffect(() => {
    if (!isEditing && wasEditing.current) trigger.current?.focus();
    wasEditing.current = isEditing;
  }, [isEditing]);

  const open = () => setIsEditing(true);

  return (
    <div className="stable-plate__title" data-editing={isEditing || undefined}>
      <h1
        className={isEditing ? 'stable-plate__spoken' : 'stable-plate__name'}
        data-name-length={nameLength(name)}
      >
        <span>{name}</span>{' '}
        {!/stable/i.test(name) && <span className="stable-plate__spoken">stable</span>}
      </h1>
      {isEditing ? (
        <StableNameForm current={ownName} onDone={() => setIsEditing(false)} />
      ) : ownName ? (
        <button
          ref={trigger}
          type="button"
          className="stable-plate__rename stable-plate__press"
          aria-label="Rename your stable"
          title="Rename your stable"
          onClick={open}
        >
          <QuillIcon />
        </button>
      ) : (
        <button
          ref={trigger}
          type="button"
          className="stable-plate__naming stable-plate__press"
          onClick={open}
        >
          Name your stable
        </button>
      )}
    </div>
  );
}
