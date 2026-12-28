/**
 * The scene of a horse's first Championship win (Equoria-km1aw).
 *
 * Owner ruling Q-DESK-1165 A: on the owner's first visit after the win, the horse, its name, the
 * Championship, a gold ribbon and one button to go on. The server says which wins are still to
 * be seen (Q-DESK-1222 A, 1223 A). The button, Escape and Back all save first and only then move
 * on; a failed save keeps the scene and says so. Several wins follow one another in one scene.
 *
 * The horse stands in a drawn winners' yard inside a gilded arch, its rosette hung on the frame and its
 * name on the plaque below.
 *
 * It waits for "While you were away" to be dismissed, see momentStage.
 */
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
} from 'react';
import { useAuth } from '@/contexts/AuthContext';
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
import { userMessageFor } from '@/lib/http/userMessage';
import type { ChampionshipSceneView } from '@/lib/api/championshipScenes';
import { crestInitial, useStallPicture } from '@/pages/stable-roster/stallPicture';
import { CeremonyArch } from './CeremonyArch';
import { GoldRibbon } from './GoldRibbon';
import { setChampionshipSceneOpen, useRecapState } from './momentStage';
import { WinnersGround } from './WinnersGround';
import './championshipScene.css';

function Winner({ scene }: { scene: ChampionshipSceneView }) {
  const { src, isCutOut, handleError } = useStallPicture({
    imageUrl: scene.imageUrl ?? undefined,
    breed: scene.breed,
  });
  return (
    <div className="championship-scene__winner">
      <div className="championship-scene__window">
        <span className="championship-scene__painting" aria-hidden="true" />
        <WinnersGround />
        <span className="championship-scene__stand">
          {src && isCutOut ? (
            <>
              <span className="championship-scene__shadow" aria-hidden="true" />
              <img
                className="championship-scene__horse"
                src={src}
                alt=""
                draggable={false}
                onError={handleError}
              />
            </>
          ) : (
            <span className="championship-scene__initial" aria-hidden="true">
              {crestInitial(scene.horseName)}
            </span>
          )}
        </span>
      </div>
      <CeremonyArch />
      <GoldRibbon className="championship-scene__ribbon" />
    </div>
  );
}

export function ChampionshipScene() {
  const { user } = useAuth();
  const recap = useRecapState();
  const { data } = useChampionshipScenes(user?.id, recap === 'closed');
  const markSeen = useMarkChampionshipSceneSeen(user?.id);

  const scene = user && recap === 'closed' ? data?.scenes[0] : undefined;
  const open = scene !== undefined;
  useEffect(() => {
    setChampionshipSceneOpen(open);
    return () => setChampionshipSceneOpen(false);
  }, [open]);

  // Continue is disabled while it saves, and a browser takes focus off a disabled button: give
  // it back, for the retry or for the next horse.
  const button = useRef<HTMLButtonElement>(null);
  const saving = markSeen.isPending;
  const horseId = scene?.horseId;
  useEffect(() => {
    if (!saving && horseId !== undefined) button.current?.focus();
  }, [saving, horseId]);

  // Escape and Back close the pop-up. It may stay open, for the next horse or for another try:
  // counting the closes gives Back its hold on the page again.
  const [closes, setCloses] = useState(0);

  const goOn = () => {
    if (scene && !markSeen.isPending) markSeen.mutate(scene.horseId);
  };
  // The second press of a double-click, or a held Enter, must not skip the next horse.
  const onPress = (event: MouseEvent) => {
    if (event.detail <= 1) goOn();
  };
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.repeat && event.key !== 'Tab') event.preventDefault();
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
          hideCloseButton
          className="championship-scene"
          onInteractOutside={(event) => event.preventDefault()}
          // A held Escape must not use up the next horse's scene.
          onEscapeKeyDown={(event) => {
            if (event.repeat) event.preventDefault();
          }}
          data-testid="championship-scene"
        >
          <div className="championship-scene__stage">
            <Winner key={scene.horseId} scene={scene} />
            <div className="championship-scene__words" aria-live="polite">
              <div className="championship-scene__plaque">
                <GameDialogTitle variant="ceremonial" className="championship-scene__name">
                  {scene.horseName}
                </GameDialogTitle>
              </div>
              <GameDialogDescription className="championship-scene__event">
                <span className="championship-scene__first">First Championship win</span>
                <span>{scene.championshipName}</span>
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
              {markSeen.isError && markSeen.variables === scene.horseId && (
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
