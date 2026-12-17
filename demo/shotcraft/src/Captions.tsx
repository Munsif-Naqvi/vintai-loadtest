// Bottom narration (Q11: 60px on a 1080 short side, on a dark plate so it reads
// over any page). Timing comes from CAPTIONS in timeline.ts.
import { AbsoluteFill, Easing, Sequence, interpolate, useCurrentFrame } from 'remotion'
import { CAPTIONS, SHOTS } from './timeline'
import { BODY, C } from './theme'

const IN = 8
const OUT = 8
const clampOpt = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const

// One caption bar; frame 0 = its first frame (mounted in a Sequence).
export const CaptionBar: React.FC<{ text: string; duration: number }> = ({ text, duration }) => {
  const f = useCurrentFrame()
  const inT = interpolate(f, [0, IN], [0, 1], { ...clampOpt, easing: Easing.bezier(0.2, 0.8, 0.3, 1) })
  const outT = interpolate(f, [duration - OUT, duration], [0, 1], { ...clampOpt, easing: Easing.in(Easing.quad) })
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 54, pointerEvents: 'none' }}>
      <div
        style={{
          fontFamily: BODY, fontSize: 60, fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.2, color: C.linen,
          background: 'rgba(19,32,26,0.9)', padding: '14px 34px 18px', borderRadius: 22, whiteSpace: 'nowrap',
          boxShadow: '0 18px 40px -16px rgba(19,32,26,0.5)',
          opacity: inT * (1 - outT), transform: `translateY(${((1 - inT) * 18 + outT * 8).toFixed(2)}px)`,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  )
}

// Absolute timing of every caption, derived from SHOTS.
export const CAPTION_UNITS = CAPTIONS.map((c) => ({ ...c, at: SHOTS[c.shot].from + c.from }))

export const Captions: React.FC = () => (
  <>
    {CAPTION_UNITS.map((c) => (
      <Sequence key={c.shot} from={c.at} durationInFrames={c.duration} name={`caption: ${c.shot}`}>
        <CaptionBar text={c.text} duration={c.duration} />
      </Sequence>
    ))}
  </>
)
