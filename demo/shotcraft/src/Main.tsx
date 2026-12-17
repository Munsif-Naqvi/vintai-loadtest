import { AbsoluteFill, Sequence } from 'remotion'
import { SHOT_COMPONENTS } from './shots'
import { SHOTS, type ShotKey } from './timeline'
import { Captions } from './Captions'

export type MainProps = { bgm: boolean }

export const Main: React.FC<MainProps> = () => (
  <AbsoluteFill style={{ background: '#fff' }}>
    {(Object.keys(SHOT_COMPONENTS) as ShotKey[]).map((key) => {
      const Shot = SHOT_COMPONENTS[key]!
      return (
        <Sequence key={key} from={SHOTS[key].from} durationInFrames={SHOTS[key].duration} name={key}>
          <Shot />
        </Sequence>
      )
    })}
    <Captions />
  </AbsoluteFill>
)
