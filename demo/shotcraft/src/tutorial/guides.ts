// The tutorials that share the mobile-browser engine: each is a script of
// chapters over its own captured app states (see scripts/capture-*.mjs).
import supplierCapture from './capture.json'
import resellerCapture from './capture-reseller.json'
import { CHAPTERS as SUPPLIER } from './script'
import { CHAPTERS as RESELLER } from './script-reseller'
import type { Chapter } from './script'
import type { State } from './engine'

export type Note = { title: string; body: string }

export type Guide = {
  key: 'supplier' | 'reseller'
  dir: string // public/<dir>: the captured tiles
  states: Record<string, State>
  chapters: Chapter[]
  notes: Record<string, Note> // email notifications, by Beat.notify.kind
  label: string // beside the wordmark in the intro
  introState: string // the page that loads in the intro
  ready: string // outro headline (full film)
  recap: string[] // outro lines (full film)
}

export const GUIDES: Record<Guide['key'], Guide> = {
  supplier: {
    key: 'supplier',
    dir: 'tut',
    states: supplierCapture.states as unknown as Record<string, State>,
    chapters: SUPPLIER,
    notes: {
      placed: { title: 'New order VNT-1006', body: 'Rewind Vintage Store bought Leather bombers & flight jackets, 80s–90s for £690.00. Your receipt and the full order details are inside.' },
      shipped: { title: 'Order VNT-1006 shipped', body: 'You marked VNT-1006 as shipped. Rewind Vintage Store has been emailed too.' },
    },
    label: 'Supplier guide',
    introState: 'c1-dash',
    ready: 'You’re ready to sell.',
    recap: ['List your bales', 'Go live and prove the grade', 'Ship your orders'],
  },
  reseller: {
    key: 'reseller',
    dir: 'tut-res',
    states: resellerCapture.states as unknown as Record<string, State>,
    chapters: RESELLER,
    notes: {
      placed: { title: 'Order VNT-1009 confirmed', body: 'Thanks for your order: Leather bombers & flight jackets, 80s–90s, £690.00. Your receipt and the full order details are inside.' },
      shipped: { title: 'Order VNT-1009 shipped', body: 'Northern Rag Co. has shipped your order to Sam Patel, 14 Brick Lane, London.' },
      completed: { title: 'Order VNT-1009 completed', body: 'You confirmed your order arrived. Northern Rag Co. has been emailed too.' },
    },
    label: 'Reseller guide',
    introState: 'r1-dash',
    ready: 'You’re ready to buy.',
    recap: ['Find bales you like', 'Watch live and buy with the grade in view', 'Track, complete and review'],
  },
}
