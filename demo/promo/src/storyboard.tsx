import React from 'react'
import { BrowserScene, FanScene, FeaturesScene, IntroScene, OutroScene, SplitScene } from './scenes'
import { around, down, focus, type Manifest, type Shot, whole } from './shots'

export type Scene = { key: string; duration: number; render: (duration: number) => React.ReactNode }

const s = (seconds: number) => Math.round(seconds * 30)

// The promo, beat by beat. A beat whose screenshot is missing (for example
// grading skipped with --no-grading) is left out and the video gets shorter.
export function storyboard(m: Manifest): Scene[] {
  const by = (prefix: string): Shot | undefined => m.shots.find((x) => x.id.startsWith(prefix))
  const scenes: (Scene | null)[] = []
  const add = (needs: (Shot | undefined)[], scene: Scene) => scenes.push(needs.every(Boolean) ? scene : null)

  const listings = by('02'), suppliers = by('03'), listing = by('04')
  const supDash = by('05'), supListings = by('06'), goLive = by('07'), supLive = by('08')
  const watching = by('10'), presenting = by('11'), buyerItem = by('12')
  const gradeStart = by('14'), supResult = by('15'), buyerResult = by('16')
  const checkout = by('17'), confirmed = by('19')
  const newOrder = by('20'), buyerOrders = by('22')

  // The Present button sits at the right end of the presenting row.
  const act = presenting?.boxes.active
  if (presenting && act) presenting.boxes.presentBtn = { x: act.x + act.w - 78, y: act.y + 10, w: 66, h: Math.max(20, act.h - 20) }

  scenes.push({ key: 'intro', duration: s(4), render: () => <IntroScene /> })

  // Opens on the listings grid: the home page's "Live & Upcoming" is empty
  // when the capture starts, so it stays out of the video.
  add([listings], {
    key: 'listings',
    duration: s(5),
    render: (d) => <BrowserScene duration={d} kicker="For resellers" text="Bales from verified UK suppliers." pane={{ shot: listings!, url: '/listings', views: [whole(listings!), down(listings!, 330)] }} />,
  })

  add([suppliers, listing], {
    key: 'fan',
    duration: s(3.5),
    render: (d) => (
      <FanScene duration={d} kicker="Browse" text="Every bale: photos, grade, price and supplier." shots={[{ shot: suppliers!, url: '/suppliers' }, { shot: listing!, url: '/listings/…' }]} />
    ),
  })

  add([supListings ?? supDash], {
    key: 'supplier-listings',
    duration: s(4.5),
    render: (d) => {
      const shot = (supListings ?? supDash)!
      return <BrowserScene duration={d} kicker="For suppliers" text="List bales with photos, price and grade." pane={{ shot, url: '/supplier/listings', views: [whole(shot), shot.boxes.hero ? focus(shot, 'hero', { minW: 1000, pad: 1.4 }) : down(shot, 200)] }} />
    },
  })

  add([goLive, supLive], {
    key: 'go-live',
    duration: s(5),
    render: (d) => (
      <BrowserScene duration={d} kicker="Live selling" text="Go live in one click." pane={{ shot: goLive!, url: '/supplier/live-sessions', views: [whole(goLive!), focus(goLive!, 'button', { minW: 820, pad: 4 })], click: 'button' }} />
    ),
  })

  add([supLive, watching], {
    key: 'join',
    duration: s(5.5),
    render: (d) => (
      <SplitScene duration={d} live kicker="Live selling" text="The supplier streams. Buyers watch in their browser." left={{ shot: supLive!, url: '/present', views: [whole(supLive!), focus(supLive!, 'video', { pad: 1.25 })] }} right={{ shot: watching!, url: '/live/…/watch', views: [whole(watching!), focus(watching!, 'video', { pad: 1.25 })] }} />
    ),
  })

  add([presenting, buyerItem], {
    key: 'present',
    duration: s(6),
    render: (d) => (
      <SplitScene duration={d} live kicker="Present any bale" text="Price, grade and stock appear for every viewer." left={{ shot: presenting!, url: '/present', views: [whole(presenting!), focus(presenting!, 'active', { minW: 1000 })], click: 'presentBtn', highlight: 'active' }} right={{ shot: buyerItem!, url: '/live/…/watch', views: [whole(buyerItem!), focus(buyerItem!, 'item', { minW: 1100, pad: 2.6 })], highlight: 'item' }} />
    ),
  })

  add([supResult, gradeStart ?? buyerResult], {
    key: 'grade',
    duration: s(6),
    render: (d) => {
      const r = supResult!.boxes.result
      const buyer = (gradeStart ?? buyerResult)!
      return (
        <SplitScene duration={d} live kicker="AI grade check" text="AI checks each bale against its declared grade, live." left={{ shot: supResult!, url: '/present', views: [whole(supResult!), r ? around(supResult!, r.x + r.w / 2 - 120, r.y + 170, 760) : whole(supResult!)] }} right={{ shot: buyer, url: '/live/…/watch', views: [whole(buyer), focus(buyer, 'video', { pad: 1.15 })] }} />
      )
    },
  })
  // Without the grading result shots, still show that grading started.
  if (!supResult && gradeStart) {
    scenes.push({ key: 'grade-start', duration: s(4), render: (d) => <BrowserScene duration={d} live kicker="AI grade check" text="Buyers watch the grade being checked." pane={{ shot: gradeStart, url: '/live/…/watch', views: [whole(gradeStart)] }} /> })
  }

  add([buyerItem], {
    key: 'buy',
    duration: s(3.5),
    render: (d) => (
      <BrowserScene duration={d} live kicker="Buy Now" text="Fixed price. No bidding, no waiting." pane={{ shot: buyerItem!, url: '/live/…/watch', views: [whole(buyerItem!), focus(buyerItem!, 'buy', { minW: 820, pad: 3 })], click: 'buy' }} />
    ),
  })

  add([checkout], {
    key: 'checkout',
    duration: s(3.5),
    render: (d) => <BrowserScene duration={d} kicker="Checkout" text="Shipping details, then a secure payment." pane={{ shot: checkout!, url: '/checkout', views: [whole(checkout!), focus(checkout!, 'next', { minW: 900, pad: 1.6 })], click: 'next' }} />,
  })

  add([confirmed], {
    key: 'confirmed',
    duration: s(3),
    render: (d) => <BrowserScene duration={d} kicker="Done" text="Order confirmed. Stock updates instantly." pane={{ shot: confirmed!, url: '/checkout', views: [whole(confirmed!), focus(confirmed!, 'confirmed', { minW: 1000, pad: 3 })], highlight: 'confirmed' }} />,
  })

  add([newOrder], {
    key: 'order',
    duration: s(4.5),
    render: (d) => (
      <SplitScene duration={d} kicker="Orders" text="The supplier ships. The buyer tracks it." left={{ shot: newOrder!, url: '/supplier/orders', views: [whole(newOrder!), newOrder!.boxes.ship ? around(newOrder!, 960, newOrder!.boxes.ship.y + 16, 1150) : whole(newOrder!)], click: 'ship' }} right={{ shot: (buyerOrders ?? confirmed ?? newOrder)!, url: '/reseller/orders', views: [whole((buyerOrders ?? confirmed ?? newOrder)!)] }} />
    ),
  })

  scenes.push({ key: 'features', duration: s(5), render: () => <FeaturesScene /> })
  scenes.push({ key: 'outro', duration: s(3.5), render: () => <OutroScene /> })
  return scenes.filter((x): x is Scene => x !== null)
}
