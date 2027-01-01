/**
 * The scene of a horse's first Championship win (Equoria-km1aw).
 *
 * Owner ruling Q-DESK-1165 A: on the owner's first visit after the win, the horse, its name, the
 * Championship, a gold ribbon and one button to go on. The server says which wins are still to
 * be seen (Q-DESK-1222 A, 1223 A). The button, Escape and Back all save first and only then move
 * on; a failed save keeps the scene and says so. Several wins follow one another in one scene.
 *
 * The horse stands in a drawn winners' yard inside a gilded arch, its rosette hung on the frame and its
 * name on the plaque below. Its picture is chosen as on the horse page (Q-DESK-984 C, 1051 A): a
 * breed's picture standing in says so, and a breed not painted yet leaves the yard without a horse,
 * the rosette in the middle of it, and says why.
 *
 * The scene opens at its top, so a low screen or large text shows the horse first. The one button
 * has the keyboard all the same, and Tab brings it into sight. When the scene opens over a page the
 * player has already used, it takes no press for a short moment; on an untouched page the first
 * press counts.
 *
 * It waits for "While you were away" to be dismissed, see momentStage. When nothing is waiting it
 * makes no request on a page load, see useChampionshipScenes.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
} from 'react';
import { useAuth } from '@/contexts/AuthContext';
import type { User } from '@/hooks/useAuth';
import {
  useChampionshipScenes,
  useMarkChampionshipSceneSeen,
} from '@/hooks/api/useChampionshipScenes';
import { Button } from '@/components/ui/button';
import { InlineError } from '@/components/ui/state';
import {
  GameDialog,
  GameDialogContent,
  GameDialogDescription,
  GameDialogTitle,
} from '@/components/ui/game';
import { useHorseStallPicture, type HorseStallPicture } from '@/hooks/useHorseStallPicture';
import { focusInView } from '@/lib/focusInView';
import { userMessageFor } from '@/lib/http/userMessage';
import { CeremonyArch } from './CeremonyArch';
import { GoldRibbon } from './GoldRibbon';
import { setChampionshipSceneOpen, useRecapState } from './momentStage';
import { WinnersGround } from './WinnersGround';
import './championshipScene.css';

/** Long enough for a press already on its way to the page below to land. */
const openingPauseMs = 700;

function Winner({ picture }: { picture: HorseStallPicture }) {
  const { src, onError } = picture;
  return (
    <div
      className={
        src
          ? 'championship-scene__winner'
          : 'championship-scene__winner championship-scene__winner--empty'
      }
    >
      <div className="championship-scene__window">
        <span className="championship-scene__painting" aria-hidden="true" />
        <WinnersGround />
        {src && (
          <span className="championship-scene__stand">
            <span className="championship-scene__shadow" aria-hidden="true" />
            <img
              className="championship-scene__horse"
              src={src}
              alt=""
              draggable={false}
              onError={onError}
            />
          </span>
        )}
      </div>
      <CeremonyArch />
      <GoldRibbon className="championship-scene__ribbon" />
    </div>
  );
}

/**
 * Drawn anew for each player, as the first-visit card of the stable is: a save the last player's
 * sign-in left without an answer never ends, and must not hold the next player's button.
 */
export function ChampionshipScene() {
  const { user } = useAuth();
  return <PlayersScene key={user?.id} user={user} />;
}

function PlayersScene({ user }: { user: User | null }) {
  const recap = useRecapState();
  const { data } = useChampionshipScenes(user, recap === 'closed');
  const markSeen = useMarkChampionshipSceneSeen(user?.id);

  const scene = user && recap === 'closed' ? data?.scenes[0] : undefined;
  const open = scene !== undefined;
  useEffect(() => {
    setChampionshipSceneOpen(open);
    return () => setChampionshipSceneOpen(false);
  }, [open]);

  const picture = useHorseStallPicture(scene?.imageUrl, scene?.breed);

  // A new horse is read from its top, however far down the last one's button was.
  const content = useRef<HTMLDivElement>(null);
  const horseId = scene?.horseId;
  useEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [horseId]);

  // The button has the keyboard from the start, without the screen scrolling down to it.
  // Continue is disabled while it saves, and a browser takes focus off a disabled button: give
  // it back, for the retry or for the next horse. After a refused save, show it and the reason.
  const button = useRef<HTMLButtonElement>(null);
  const saving = markSeen.isPending;
  const refused = markSeen.isError && markSeen.variables === horseId;
  useEffect(() => {
    if (!saving && horseId !== undefined) button.current?.focus({ preventScroll: !refused });
  }, [saving, horseId, refused]);

  // Escape and Back close the pop-up. It may stay open, for the next horse or for another try:
  // counting the closes gives Back its hold on the page again.
  const [closes, setCloses] = useState(0);

  // The scene can open over a page the player is using and take the keyboard: an Enter meant for
  // that page must not mark the win seen. The page has been in use if it was once without a scene
  // waiting (a win settled since, back in the tab), or was pressed while no scene was open (a page
  // load with a win waiting, or "While you were away" closed). A screen reader's activation may
  // send only a click.
  const nothingWaiting = data?.scenes.length === 0;
  const pageInUse = useRef(false);
  const takesPressesFrom = useRef(0);
  useLayoutEffect(() => {
    if (open) return undefined;
    const used = () => {
      pageInUse.current = true;
    };
    // In the capture phase: nothing on the page can keep a press from being seen.
    const presses = ['keydown', 'pointerdown', 'click'];
    presses.forEach((press) => window.addEventListener(press, used, true));
    return () => presses.forEach((press) => window.removeEventListener(press, used, true));
  }, [open]);
  useLayoutEffect(() => {
    if (nothingWaiting) pageInUse.current = true;
    if (open && pageInUse.current) {
      pageInUse.current = false;
      takesPressesFrom.current = performance.now() + openingPauseMs;
    }
  }, [nothingWaiting, open]);

  const goOn = () => {
    if (!scene || markSeen.isPending || performance.now() < takesPressesFrom.current) return;
    markSeen.mutate(scene.horseId);
  };
  // The second press of a double-click, or a held Enter, must not skip the next horse.
  const onPress = (event: MouseEvent) => {
    if (event.detail <= 1) goOn();
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Tab') focusInView(event.currentTarget);
    else if (event.repeat) event.preventDefault();
  };

  return (
    <GameDialog
      open={open}
      backKey={closes}
      onOpenChange={(next) => {
        if (next) return;
        setCloses((count) => count + 1);
        goOn();
      }}
    >
      {scene && (
        <GameDialogContent
          ref={content}
          hideCloseButton
          // As the dialog opens, its content appears a moment after this component's effects
          // have run, and its own focus would scroll down to the button.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            button.current?.focus({ preventScroll: true });
          }}
          className="championship-scene"
          onInteractOutside={(event) => event.preventDefault()}
          // A held Escape must not use up the next horse's scene.
          onEscapeKeyDown={(event) => {
            if (event.repeat) event.preventDefault();
          }}
          data-testid="championship-scene"
        >
          <div className="championship-scene__stage">
            <Winner key={scene.horseId} picture={picture} />
            <div className="championship-scene__words" aria-live="polite">
              <div className="championship-scene__plaque">
                <GameDialogTitle variant="ceremonial" className="championship-scene__name">
                  {scene.horseName}
                </GameDialogTitle>
              </div>
              <GameDialogDescription className="championship-scene__event">
                <span className="championship-scene__first">First Championship win</span>
                <span>{scene.championshipName}</span>
                {picture.note && <span className="championship-scene__note">{picture.note}</span>}
              </GameDialogDescription>
            </div>
            <div className="championship-scene__actions">
              <Button
                ref={button}
                size="lg"
                pending={markSeen.isPending}
                onClick={onPress}
                onKeyDown={onKeyDown}
              >
                Continue
              </Button>
              {refused && (
                <InlineError
                  message={`${userMessageFor(markSeen.error).title}. Press Continue to try again.`}
                />
              )}
            </div>
          </div>
        </GameDialogContent>
      )}
    </GameDialog>
  );
}

export default ChampionshipScene;
