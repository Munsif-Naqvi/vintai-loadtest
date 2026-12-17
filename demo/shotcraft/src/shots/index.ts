import type React from 'react'
import type { ShotKey } from '../timeline'
import { BrandOpen } from './BrandOpen'
import { HeroBale } from './HeroBale'

export const SHOT_COMPONENTS: Partial<Record<ShotKey, React.FC>> = {
  open: BrandOpen,
  hero: HeroBale,
}
