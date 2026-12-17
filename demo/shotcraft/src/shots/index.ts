import type React from 'react'
import type { ShotKey } from '../timeline'
import { BrandOpen } from './BrandOpen'
import { HeroBale } from './HeroBale'
import { DeckDeal } from './DeckDeal'
import { BuyNow } from './BuyNow'
import { GradeScan } from './GradeScan'
import { LiveWatch } from './LiveWatch'
import { OrdersEmbed } from './OrdersEmbed'
import { Outro } from './Outro'
import { TitleBuy, TitleLive } from './TitleCard'

export const SHOT_COMPONENTS: Partial<Record<ShotKey, React.FC>> = {
  open: BrandOpen,
  hero: HeroBale,
  deal: DeckDeal,
  title1: TitleLive,
  live: LiveWatch,
  grade: GradeScan,
  title2: TitleBuy,
  buy: BuyNow,
  orders: OrdersEmbed,
  outro: Outro,
}
