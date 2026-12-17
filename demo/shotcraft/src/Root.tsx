import { Composition } from 'remotion'
import { Main, type MainProps } from './Main'
import { SHOT_COMPONENTS } from './shots'
import { SHOTS, TOTAL, type ShotKey } from './timeline'
import { FPS, H, W, useFontsReady } from './theme'

export const Root: React.FC = () => {
  useFontsReady()
  return (
    <>
      <Composition id="VintaiPromo" component={Main} durationInFrames={TOTAL} fps={FPS} width={W} height={H} defaultProps={{ bgm: true } satisfies MainProps} />
      {/* One composition per shot, for still-frame checks. */}
      {(Object.keys(SHOT_COMPONENTS) as ShotKey[]).map((key) => (
        <Composition key={key} id={`shot-${key}`} component={SHOT_COMPONENTS[key]!} durationInFrames={SHOTS[key].duration} fps={FPS} width={W} height={H} />
      ))}
    </>
  )
}
