import { AbsoluteFill, Audio, Sequence, interpolate, staticFile } from 'remotion'
import { SHOT_COMPONENTS } from './shots'
import { SHOTS, TOTAL, type ShotKey } from './timeline'
import { BGM, SFX } from './sound'
import { Captions } from './Captions'
import { useFontsReady } from './theme'

export type MainProps = { bgm: boolean }

export const Main: React.FC<MainProps> = ({ bgm }) => {
  useFontsReady()
  return (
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
      {bgm && (
        <Audio
          src={staticFile(BGM.src)}
          volume={(f) => BGM.volume * interpolate(f, [0, BGM.fadeIn, TOTAL - BGM.fadeOut, TOTAL], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
        />
      )}
      {SFX.map((s, i) => (
        <Sequence key={i} from={s.from} durationInFrames={s.durationInFrames} name={`sfx: ${s.note}`} layout="none">
          <Audio src={staticFile(s.src)} volume={s.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  )
}
