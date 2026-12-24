/**
 * StableBarns — the player's own barns, a slim row of pills above the tabs of the
 * stable page (Equoria-7ho8q.6.11), in the look of Stacey's approved pictures
 * (Q-DESK-1108 A). It is only there for a player who has barn spaces (BF-03).
 *
 * A pill opens its barn. New Barn, Move a Horse and, while a barn is open, Edit
 * Barn each open one small form under the pills; the page moves down for it, so
 * it covers nothing. Everything today's CustomBarnRail does has its place here,
 * with the same calls.
 *
 * The open barn lives in the page link (useRosterView). Place this before
 * StableTools, so that it scrolls away and the tabs stay.
 *
 * No page uses it yet; Equoria-7ho8q.6.9 does.
 */
import React from 'react';
import {
  useAssignCustomBarnHorse,
  useCreateCustomBarn,
  useCustomBarns,
  useDeleteCustomBarn,
  useRenameCustomBarn,
  useSetActiveCustomBarn,
  useUnassignCustomBarnHorse,
} from '@/hooks/api/useCustomBarns';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import type { useRosterView } from '@/hooks/useRosterView';
import type { CustomBarn, CustomBarnRoster } from '@/lib/api/customBarns';
import { userMessageFor } from '@/lib/http/userMessage';
import { phoneSceneMedia } from './stableArt';
import './stableScene.css';
import './stableTools.css';
import './stableBarns.css';

/** As the server counts them (customBarnNameMaxLength). */
const barnNameMaxLength = 40;

type FormName = 'new' | 'move' | 'edit';

export interface StableBarnsProps {
  view: Pick<ReturnType<typeof useRosterView>, 'selectedBarnId' | 'setBarn'>;
}

export function StableBarns({ view }: StableBarnsProps) {
  const { data: roster, errorUpdateCount, refetch } = useCustomBarns();
  // What holds the row and the tabs, once Try Again has been pressed.
  const [retriedIn, setRetriedIn] = React.useState<HTMLElement | null>(null);
  const hasNoSpaces = roster?.slots === 0;
  // No row to hand focus to: the open tab, next below, takes it.
  React.useLayoutEffect(() => {
    if (!hasNoSpaces || document.activeElement !== document.body) return;
    retriedIn?.querySelector<HTMLElement>('[role="tablist"] [aria-selected="true"]')?.focus();
  }, [hasNoSpaces, retriedIn]);
  if (roster) {
    if (hasNoSpaces) return null;
    return <BarnRow roster={roster} view={view} takesFocus={retriedIn !== null} />;
  }
  // It stays while the barns are read again: taken away, its button would drop focus,
  // and the horses below would move.
  if (errorUpdateCount === 0) return null;
  return (
    <div className="stable-barns" role="alert">
      {/* Drawn anew after each failure, so that each one is read out. */}
      <p key={errorUpdateCount} className="stable-barns__words">
        Your barns could not be loaded.
      </p>
      <button
        type="button"
        className="stable-pill stable-pill--press stable-barns__do"
        onClick={(event) => {
          setRetriedIn(event.currentTarget.parentElement!.parentElement);
          void refetch();
        }}
      >
        Try Again
      </button>
    </div>
  );
}

/**
 * One barn call at a time; a second press while one is on its way does nothing.
 * It waits on the call itself, not on the form that made it: the barns can be
 * read again, and the form gone from the page, before the call is through.
 */
function useBarnCalls() {
  const isBusy = React.useRef(false);
  /** What held focus when the call was made. */
  const madeFrom = React.useRef<Element | null>(null);
  const [isWaiting, setIsWaiting] = React.useState(false);
  const [error, setError] = React.useState<unknown>(null);
  const run = <Variables,>(
    call: { mutateAsync: (variables: Variables) => Promise<unknown> },
    variables: Variables,
    onDone: () => void
  ) => {
    if (isBusy.current) return;
    isBusy.current = true;
    madeFrom.current = document.activeElement;
    setIsWaiting(true);
    setError(null);
    call
      .mutateAsync(variables)
      .then(onDone, setError)
      .finally(() => {
        isBusy.current = false;
        setIsWaiting(false);
      });
  };
  return { run, madeFrom, isWaiting, error, forgetError: () => setError(null) };
}

/**
 * Hands focus to a part of the row that may only be drawn a moment later. It moves
 * only from where it was, or from nowhere: a player who has gone elsewhere
 * meanwhile, in the row or on the page, is left there.
 */
function useFocusNext(first: string | null) {
  const row = React.useRef<HTMLElement>(null);
  const next = React.useRef<{ part: string; from: Element | null } | null>(
    first === null ? null : { part: first, from: null }
  );
  React.useLayoutEffect(() => {
    if (!next.current) return;
    const { activeElement: held } = document;
    if (held && held !== document.body && held !== next.current.from) {
      next.current = null;
      return;
    }
    const part = row.current?.querySelector<HTMLElement>(next.current.part);
    if (!part) return;
    next.current = null;
    part.focus();
  });
  return {
    row,
    focusNext: (part: string | null, from = document.activeElement) => {
      next.current = part === null ? null : { part, from };
    },
  };
}

/** The barns that stand in the row until the player asks for all of them. */
function firstBarns(barns: CustomBarn[], openId: number | null, room: number) {
  const first = barns.filter(({ id, isActive }, at) => at < room || id === openId || isActive);
  // A button that would hide only one barn takes that barn's place for nothing.
  return first.length >= barns.length - 1 ? barns : first;
}

const horseWords = (count: number) =>
  `${count.toLocaleString()} ${count === 1 ? 'horse' : 'horses'}`;

function BarnRow({
  roster,
  view,
  takesFocus,
}: StableBarnsProps & { roster: CustomBarnRoster; takesFocus: boolean }) {
  const { slots, barns, horses } = roster;
  const baseId = React.useId();
  const isPhone = useMediaQuery(phoneSceneMedia);
  const [showsAll, setShowsAll] = React.useState(false);
  const [form, setForm] = React.useState<{ name: FormName; barnId: number | null } | null>(null);
  const [said, setSaid] = React.useState('');
  const { run, madeFrom, isWaiting, error, forgetError } = useBarnCalls();
  const { row, focusNext } = useFocusNext(takesFocus ? 'h2' : null);
  /** The form the player opened last, whether or not it is still there. */
  const opened = React.useRef<typeof form>(null);
  const isOnPage = React.useRef(false);
  React.useEffect(() => {
    isOnPage.current = true;
    return () => {
      isOnPage.current = false;
    };
  }, []);

  const open = barns.find(({ id }) => id === view.selectedBarnId);
  const canMove = barns.length > 0 && horses.length > 0;
  const actions: { name: FormName; words: string }[] = [
    ...(slots > barns.length ? [{ name: 'new' as const, words: 'New Barn' }] : []),
    ...(canMove ? [{ name: 'move' as const, words: 'Move a Horse' }] : []),
    ...(open ? [{ name: 'edit' as const, words: 'Edit Barn' }] : []),
  ];
  // Edit Barn is about one barn: another one opened, or none, closes it.
  const isStale =
    form !== null &&
    (!actions.some(({ name }) => name === form.name) ||
      (form.name === 'edit' && form.barnId !== open?.id));
  if (isStale) setForm(null);
  const shownForm = isStale ? null : form;

  const first = firstBarns(barns, open?.id ?? null, isPhone ? 1 : 6);
  const shown = showsAll ? barns : first;

  const openForm = (name: FormName) => {
    forgetError();
    opened.current = { name, barnId: open?.id ?? null };
    setForm(opened.current);
    focusNext({ new: 'input', move: 'select', edit: null }[name]);
  };
  const closeForm = () => {
    if (!shownForm) return;
    forgetError();
    setForm(null);
    focusNext(`[data-opens="${shownForm.name}"]`);
  };
  // A call ends after the drawing that made it; a form opened since is left alone.
  const isLastOpened = () => opened.current === shownForm;
  const act = {
    run,
    focusNext: (selector: string | null) => {
      if (isLastOpened()) focusNext(selector, madeFrom.current);
    },
    say: setSaid,
  };

  return (
    <section
      ref={row}
      className="stable-barns"
      aria-labelledby={`${baseId}-title`}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !shownForm) return;
        event.preventDefault(); // Refine, open beside it, stays.
        closeForm();
      }}
    >
      <h2 id={`${baseId}-title`} className="stable-barns__title" tabIndex={-1}>
        Your Barns
      </h2>
      <p className="stable-barns__words">
        {barns.length.toLocaleString()} of {slots.toLocaleString()} barn spaces
        <span className="stable-spoken"> in use</span>
      </p>
      {shown.map((barn) => (
        <button
          key={barn.id}
          type="button"
          data-barn={barn.id}
          className="stable-pill stable-pill--press stable-barns__barn"
          aria-pressed={barn.id === open?.id}
          onClick={() => view.setBarn(`custom:${barn.id}`)}
        >
          <span className="stable-barns__name">
            {barn.name}
            <span className="stable-spoken">
              , {horseWords(barn.horses.length)}
              {barn.isActive && ', Active'}
            </span>{' '}
            <span className="stable-tabs__count" aria-hidden="true">
              ({barn.horses.length.toLocaleString()})
            </span>
          </span>
          {barn.isActive && (
            <span className="stable-barns__active" aria-hidden="true">
              Active
            </span>
          )}
        </button>
      ))}
      {first.length < barns.length && (
        <button
          type="button"
          className="stable-pill stable-pill--press stable-barns__more"
          aria-expanded={showsAll}
          onClick={() => setShowsAll(!showsAll)}
        >
          {showsAll ? 'Fewer Barns' : `All ${barns.length.toLocaleString()} Barns`}
        </button>
      )}
      {actions.map(({ name, words }) => (
        <button
          key={name}
          type="button"
          data-opens={name}
          className="stable-pill stable-pill--press stable-barns__do"
          aria-expanded={shownForm?.name === name}
          aria-controls={shownForm?.name === name ? `${baseId}-form` : undefined}
          onClick={() => (shownForm?.name === name ? closeForm() : openForm(name))}
        >
          {words}
        </button>
      ))}

      {shownForm && (
        <div
          id={`${baseId}-form`}
          className="stable-barns__sheet"
          data-waiting={isWaiting || undefined}
        >
          {shownForm.name === 'new' && (
            <NewBarn
              {...act}
              before={barns}
              onMade={() => {
                if (isLastOpened()) setForm(null);
                setShowsAll(true);
              }}
            />
          )}
          {shownForm.name === 'move' && (
            <MoveHorse {...act} roster={roster} startsWith={shownForm.barnId} />
          )}
          {shownForm.name === 'edit' && open && (
            <EditBarn
              {...act}
              barn={open}
              onRemoved={() => {
                if (isLastOpened()) setForm(null);
                // Only while the address still names this barn: the player may have left
                // the page, or opened another barn, while it was on its way. Come back
                // since, they have a new row, and choices this one does not know.
                if (!isOnPage.current) return;
                const named = new URLSearchParams(window.location.search).get('barn');
                if (named === String(open.id)) view.setBarn('all');
              }}
            />
          )}
          <button
            type="button"
            className="stable-pill stable-pill--press stable-barns__close"
            onClick={closeForm}
          >
            Close
          </button>
        </div>
      )}
      {error !== null && (
        <p className="stable-barns__problem" role="alert">
          {userMessageFor(error).message}
        </p>
      )}
      <p className="stable-spoken" role="status">
        {said}
      </p>
    </section>
  );
}

interface FormProps {
  run: ReturnType<typeof useBarnCalls>['run'];
  focusNext: (selector: string | null) => void;
  /** For a screen reader; the row itself shows what changed. */
  say: (words: string) => void;
}

function NewBarn({
  run,
  focusNext,
  say,
  before,
  onMade,
}: FormProps & { before: CustomBarn[]; onMade: () => void }) {
  const [name, setName] = React.useState('');
  const createBarn = useCreateCustomBarn();
  return (
    <form
      className="stable-barns__line"
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        const known = before.map(({ id }) => `:not([data-barn="${id}"])`).join('');
        run(createBarn, name, () => {
          say(`${name.trim()} is ready.`);
          focusNext(`[data-barn]${known}`);
          onMade();
        });
      }}
    >
      <label className="stable-barns__field">
        <span>Name your new barn</span>
        <input
          value={name}
          maxLength={barnNameMaxLength}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <button
        type="submit"
        className="stable-pill stable-pill--press stable-barns__do"
        disabled={!name.trim()}
      >
        Create Barn
      </button>
    </form>
  );
}

function MoveHorse({
  run,
  focusNext,
  say,
  roster,
  startsWith,
}: FormProps & { roster: CustomBarnRoster; startsWith: number | null }) {
  const { barns } = roster;
  const [horseId, setHorseId] = React.useState('');
  const [barnId, setBarnId] = React.useState(startsWith === null ? '' : String(startsWith));
  const assignHorse = useAssignCustomBarnHorse();
  const horses = React.useMemo(
    () => [...roster.horses].sort((one, other) => one.name.localeCompare(other.name)),
    [roster.horses]
  );
  const horse = horses.find(({ id }) => String(id) === horseId);
  const barn = barns.find(({ id }) => String(id) === barnId);
  return (
    <form
      className="stable-barns__line"
      onSubmit={(event) => {
        event.preventDefault();
        if (!horse || !barn) return;
        run(assignHorse, { barnId: barn.id, horseId: horse.id }, () => {
          say(`${horse.name} is in ${barn.name}.`);
          focusNext('select');
          setHorseId('');
        });
      }}
    >
      <label className="stable-barns__field">
        <span>Horse</span>
        <select value={horse ? horseId : ''} onChange={(event) => setHorseId(event.target.value)}>
          <option value="">Choose a horse</option>
          {horses.map(({ id, name, customBarnId }) => {
            const home = barns.find((each) => each.id === customBarnId);
            return (
              <option key={id} value={id}>
                {home ? `${name} (in ${home.name})` : name}
              </option>
            );
          })}
        </select>
      </label>
      <label className="stable-barns__field">
        <span>To barn</span>
        <select value={barn ? barnId : ''} onChange={(event) => setBarnId(event.target.value)}>
          <option value="">Choose a barn</option>
          {barns.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="submit"
        className="stable-pill stable-pill--press stable-barns__do"
        disabled={!horse || !barn}
      >
        Move Horse
      </button>
    </form>
  );
}

function EditBarn({
  run,
  focusNext,
  say,
  barn,
  onRemoved,
}: FormProps & { barn: CustomBarn; onRemoved: () => void }) {
  const [name, setName] = React.useState(barn.name);
  const renameBarn = useRenameCustomBarn();
  const setActive = useSetActiveCustomBarn();
  const unassignHorse = useUnassignCustomBarnHorse();
  const deleteBarn = useDeleteCustomBarn();
  return (
    <>
      <form
        className="stable-barns__line"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) return;
          run(renameBarn, { barnId: barn.id, name }, () => say(`Renamed ${name.trim()}.`));
        }}
      >
        <label className="stable-barns__field">
          <span>Barn name</span>
          <input
            value={name}
            maxLength={barnNameMaxLength}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button
          type="submit"
          className="stable-pill stable-pill--press stable-barns__do"
          disabled={!name.trim()}
        >
          Rename
        </button>
        <button
          type="button"
          className="stable-pill stable-pill--press stable-barns__do"
          onClick={() =>
            run(setActive, barn.isActive ? null : barn.id, () =>
              say(barn.isActive ? 'No barn is Active.' : `${barn.name} is Active for shows.`)
            )
          }
        >
          {barn.isActive ? 'Clear Active Barn' : 'Make Active for Shows'}
        </button>
      </form>

      {barn.horses.length > 0 && (
        <ul className="stable-barns__horses" aria-label={`Horses in ${barn.name}`}>
          {barn.horses.map((horse, at) => {
            const next = barn.horses[at + 1] ?? barn.horses[at - 1];
            return (
              <li key={horse.id}>
                <button
                  type="button"
                  data-horse={horse.id}
                  className="stable-pill stable-pill--press"
                  onClick={() =>
                    run(unassignHorse, horse.id, () => {
                      say(`${horse.name} is out of ${barn.name}.`);
                      focusNext(next ? `[data-horse="${next.id}"]` : 'input');
                    })
                  }
                >
                  <span className="stable-barns__name">
                    <span className="stable-barns__quiet">Take</span> {horse.name}{' '}
                    <span className="stable-barns__quiet">Out</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="stable-barns__line">
        <button
          type="button"
          className="stable-pill stable-pill--press stable-barns__remove"
          onClick={() =>
            run(deleteBarn, barn.id, () => {
              say(`${barn.name} is gone. Its horses stay in your stable.`);
              focusNext('h2');
              onRemoved();
            })
          }
        >
          Remove Barn
        </button>
        <p className="stable-barns__words">Its horses stay in your stable.</p>
      </div>
    </>
  );
}
