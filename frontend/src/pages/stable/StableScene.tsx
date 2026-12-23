/**
 * StableScene — the painting of the stable at night (Equoria-7ho8q.6.4), between
 * the name plate and the horses. It is scenery, so it says nothing aloud.
 *
 * No page uses it yet; Equoria-7ho8q.6.9 does.
 */
import { phoneSceneMedia, stableArt } from './stableArt';
import './stableScene.css';

export function StableScene() {
  const { wideScene, phoneScene } = stableArt;
  return (
    <div className="stable-scene">
      <div className="stable-scene__band">
        <picture>
          <source
            media={phoneSceneMedia}
            srcSet={phoneScene.src}
            width={phoneScene.width}
            height={phoneScene.height}
          />
          <img
            className="stable-scene__painting"
            src={wideScene.src}
            width={wideScene.width}
            height={wideScene.height}
            alt=""
            fetchPriority="high"
            decoding="async"
            draggable={false}
          />
        </picture>
      </div>
    </div>
  );
}
