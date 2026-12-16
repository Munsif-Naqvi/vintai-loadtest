import React from 'react'
import { AbsoluteFill, type CalculateMetadataFunction, staticFile } from 'remotion'
import { TransitionSeries, linearTiming } from '@remotion/transitions'
import { fade } from '@remotion/transitions/fade'
import { slide } from '@remotion/transitions/slide'
import type { Manifest } from './shots'
import { storyboard } from './storyboard'
import { C, TRANSITION } from './theme'

export type PromoProps = { manifest: Manifest | null }

export const calculatePromoMetadata: CalculateMetadataFunction<PromoProps> = async () => {
  const manifest: Manifest = await fetch(staticFile('shots/shots.json')).then((r) => r.json())
  const scenes = storyboard(manifest)
  const total = scenes.reduce((sum, s) => sum + s.duration, 0) - TRANSITION * (scenes.length - 1)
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
            <TransitionSeries.Sequence key={scene.key} durationInFrames={scene.duration}>
              {scene.render(scene.duration)}
            </TransitionSeries.Sequence>,
          ]
          if (i < scenes.length - 1) {
            const presentation = i % 3 === 2 ? slide({ direction: 'from-right' }) : fade()
            items.push(<TransitionSeries.Transition key={`${scene.key}-t`} presentation={presentation} timing={linearTiming({ durationInFrames: TRANSITION })} />)
          }
          return items
        })}
      </TransitionSeries>
    </AbsoluteFill>
  )
}
