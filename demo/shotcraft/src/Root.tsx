import { Composition } from 'remotion'
import { Main, type MainProps } from './Main'
import { SHOT_COMPONENTS } from './shots'
import { SHOTS, TOTAL, type ShotKey } from './timeline'
import { FPS, H, W, useFontsReady } from './theme'
import { Tutorial, tutorialDuration, type TutorialProps } from './tutorial/Tutorial'

export const Root: React.FC = () => {
  useFontsReady()
  return (
    <>
      <Composition id="VintaiPromo" component={Main} durationInFrames={TOTAL} fps={FPS} width={W} height={H} defaultProps={{ bgm: true } satisfies MainProps} />
      {/* Supplier tutorial, mobile browser: the full film and one per chapter. */}
      <Composition id="SupplierMobile" component={Tutorial} durationInFrames={tutorialDuration()} fps={FPS} width={1080} height={1920} defaultProps={{ bgm: true } satisfies TutorialProps} />
      {[0, 1, 2].map((c) => (
        <Composition key={c} id={`SupplierMobile-ch${c + 1}`} component={Tutorial} durationInFrames={tutorialDuration(c)} fps={FPS} width={1080} height={1920} defaultProps={{ chapter: c, bgm: true } satisfies TutorialProps} />
      ))}
      {/* One composition per shot, for still-frame checks. */}
      {(Object.keys(SHOT_COMPONENTS) as ShotKey[]).map((key) => (
        <Composition key={key} id={`shot-${key}`} component={SHOT_COMPONENTS[key]!} durationInFrames={SHOTS[key].duration} fps={FPS} width={W} height={H} />
      ))}
    </>
  )
}
