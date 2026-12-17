import React from 'react'
import { Composition } from 'remotion'
import { Promo, calculatePromoMetadata, type PromoProps } from './Promo'
import { FPS, H, W } from './theme'
import { PromoV6, TOTAL } from './v6/PromoV6'

export function Root() {
  return (
    <>
    <Composition
      id="Promo"
      component={Promo}
      width={W}
      height={H}
      fps={FPS}
      durationInFrames={30 * 70}
      defaultProps={{ manifest: null }}
      calculateMetadata={calculatePromoMetadata}
    />
    <Composition id="PromoV6" component={PromoV6} width={W} height={H} fps={FPS} durationInFrames={TOTAL} defaultProps={{ bgm: true }} />
    </>
  )
}
