import React from 'react'
import { AbsoluteFill, type CalculateMetadataFunction, staticFile } from 'remotion'
import { TransitionSeries, linearTiming } from '@remotion/transitions'
import { slide } from '@remotion/transitions/slide'
import type { Manifest } from './shots'
import { storyboard } from './storyboard'
import { C, TRANSITION } from './theme'

export type PromoProps = { manifest: Manifest | null }

export const calculatePromoMetadata: CalculateMetadataFunction<PromoProps> = async () => {
  const manifest: Manifest = await fetch(staticFile('shots/shots.json')).then((r) => r.json())
  const scenes = storyboard(manifest)
  const slides = scenes.slice(1).filter((s) => s.enter !== 'cut').length
  const total = scenes.reduce((sum, s) => sum + s.duration, 0) - TRANSITION * slides
  return { durationInFrames: total, props: { manifest } }
}

export function Promo({ manifest }: PromoProps) {
  if (!manifest) return <AbsoluteFill style={{ background: C.cream }} />
  const scenes = storyboard(manifest)
  return (
    <AbsoluteFill style={{ background: C.cream }}>
      <TransitionSeries>
        {scenes.flatMap((scene, i) => {
          const items = [
            <TransitionSeries.Sequence key={scene.key} name={scene.key} durationInFrames={scene.duration}>
              {scene.render(scene.duration)}
            </TransitionSeries.Sequence>,
          ]
          const next = scenes[i + 1]
          if (next && next.enter !== 'cut') {
            const presentation = slide({ direction: 'from-right' })
            items.push(<TransitionSeries.Transition key={`${scene.key}-t`} presentation={presentation} timing={linearTiming({ durationInFrames: TRANSITION })} />)
          }
          return items
        })}
      </TransitionSeries>
    </AbsoluteFill>
  )
}
