import React from 'react'
import { BrowserScene, ChapterScene, FanScene, FeaturesScene, IntroScene, OutroScene, SplitScene } from './scenes'
import { around, down, focus, type Manifest, type Shot, whole } from './shots'

export type Scene = { key: string; duration: number; render: (duration: number) => React.ReactNode }

const s = (seconds: number) => Math.round(seconds * 30)

// The promo, beat by beat. Feature scenes open with their title for ~1.4 s
// (INTRO) before the screen. A beat whose screenshot is missing is left out.
// Live selling is its own dark chapter, the longest part of the video.
export function storyboard(m: Manifest): Scene[] {
  const by = (prefix: string): Shot | undefined => m.shots.find((x) => x.id.startsWith(prefix))
  const scenes: (Scene | null)[] = []
  const add = (needs: (Shot | undefined)[], scene: Scene) => scenes.push(needs.every(Boolean) ? scene : null)

  const listings = by('02'), suppliers = by('03'), listing = by('04')
  const supDash = by('05'), supListings = by('06'), goLive = by('07'), supLive = by('08')
  const liveNow = by('09'), watching = by('10'), presenting = by('11'), buyerItem = by('12')
  const gradeStart = by('14'), supResult = by('15'), buyerResult = by('16')
  const checkout = by('17'), confirmed = by('19')
  const newOrder = by('20'), buyerOrders = by('22')

  // The Present button sits at the right end of the presenting row.
  const act = presenting?.boxes.active
  if (presenting && act) presenting.boxes.presentBtn = { x: act.x + act.w - 78, y: act.y + 10, w: 66, h: Math.max(20, act.h - 20) }

  scenes.push({ key: 'intro', duration: s(3.5), render: () => <IntroScene /> })

  // Marketplace ---------------------------------------------------------------
  add([listings], {
    key: 'listings',
    duration: s(5),
    render: (d) => <BrowserScene duration={d} kicker="For resellers" text="Bales from verified UK suppliers." pane={{ shot: listings!, url: '/listings', views: [whole(listings!), down(listings!, 330)] }} />,
  })
  add([suppliers, listing], {
    key: 'fan',
    duration: s(4),
    render: (d) => <FanScene duration={d} kicker="Browse" text="Photos, grade, price and supplier." shots={[{ shot: suppliers!, url: '/suppliers' }, { shot: listing!, url: '/listings/…' }]} />,
  })
  add([supListings ?? supDash], {
    key: 'supplier-listings',
    duration: s(4.5),
    render: (d) => {
      const shot = (supListings ?? supDash)!
      return <BrowserScene duration={d} kicker="For suppliers" text="List bales in minutes." pane={{ shot, url: '/supplier/listings', views: [whole(shot), shot.boxes.hero ? focus(shot, 'hero', { minW: 1000, pad: 1.4 }) : down(shot, 200)] }} />
    },
  })

  // Live selling --------------------------------------------------------------
  scenes.push({ key: 'live-chapter', duration: s(2.2), render: (d) => <ChapterScene duration={d} live text="Then go live." /> })

  add([goLive], {
    key: 'go-live',
    duration: s(5),
    render: (d) => <BrowserScene dark duration={d} kicker="Suppliers" text="Go live in one click." pane={{ shot: goLive!, url: '/supplier/live-sessions', views: [whole(goLive!), focus(goLive!, 'form', { minW: 1100, pad: 1.05 })], click: 'button' }} />,
  })
  add([supLive], {
    key: 'broadcast',
    duration: s(4.5),
    render: (d) => <BrowserScene dark live duration={d} kicker="Suppliers" text="Stream straight from the browser." pane={{ shot: supLive!, url: '/present', views: [whole(supLive!), focus(supLive!, 'video', { pad: 1.12 })] }} />,
  })
  add([liveNow], {
    key: 'discover',
    duration: s(4.5),
    render: (d) => <BrowserScene dark duration={d} kicker="Buyers" text="Buyers see who's live." pane={{ shot: liveNow!, url: '/live', views: [whole(liveNow!), focus(liveNow!, 'card', { minW: 820, pad: 1.8 })], click: 'card' }} />,
  })
  add([watching], {
    key: 'watch',
    duration: s(4.5),
    render: (d) => <BrowserScene dark live duration={d} kicker="Buyers" text="And tune in instantly." pane={{ shot: watching!, url: '/live/…/watch', views: [whole(watching!), focus(watching!, 'video', { pad: 1.1 })] }} />,
  })
  add([presenting, buyerItem], {
    key: 'present',
    duration: s(6.5),
    render: (d) => (
      <SplitScene dark live duration={d} kicker="Present any bale" text="On screen for every buyer, instantly." left={{ shot: presenting!, url: '/present', views: [whole(presenting!), focus(presenting!, 'active', { minW: 1000 })], click: 'presentBtn', highlight: 'active' }} right={{ shot: buyerItem!, url: '/live/…/watch', views: [whole(buyerItem!), focus(buyerItem!, 'item', { minW: 1000, pad: 2.6 })], highlight: 'item' }} />
    ),
  })
  add([supResult, gradeStart ?? buyerResult], {
    key: 'grade',
    duration: s(6),
    render: (d) => {
      const r = supResult!.boxes.result
      const buyer = (gradeStart ?? buyerResult)!
      return (
        <SplitScene dark live duration={d} kicker="AI grade check" text="AI checks the grade, live on camera." left={{ shot: supResult!, url: '/present', views: [whole(supResult!), r ? around(supResult!, r.x + r.w / 2 - 120, r.y + 170, 760) : whole(supResult!)] }} right={{ shot: buyer, url: '/live/…/watch', views: [whole(buyer), focus(buyer, 'video', { pad: 1.15 })] }} />
      )
    },
  })
  add([buyerItem], {
    key: 'buy',
    duration: s(4.5),
    render: (d) => <BrowserScene dark live duration={d} kicker="Buy Now" text="Fixed price. No bidding." pane={{ shot: buyerItem!, url: '/live/…/watch', views: [whole(buyerItem!), focus(buyerItem!, 'buy', { minW: 820, pad: 3 })], click: 'buy' }} />,
  })

  // Checkout and orders -------------------------------------------------------
  add([checkout], {
    key: 'checkout',
    duration: s(4.5),
    render: (d) => <BrowserScene duration={d} kicker="Checkout" text="Ship to, pay, done." pane={{ shot: checkout!, url: '/checkout', views: [whole(checkout!), focus(checkout!, 'next', { minW: 900, pad: 1.6 })], click: 'next' }} />,
  })
  add([confirmed], {
    key: 'confirmed',
    duration: s(3.5),
    render: (d) => <BrowserScene duration={d} kicker="Paid" text="Order confirmed." pane={{ shot: confirmed!, url: '/checkout', views: [whole(confirmed!), focus(confirmed!, 'confirmed', { minW: 1000, pad: 3 })], highlight: 'confirmed' }} />,
  })
  add([newOrder], {
    key: 'order',
    duration: s(5),
    render: (d) => (
      <SplitScene duration={d} kicker="Orders" text="Supplier ships. Buyer tracks." left={{ shot: newOrder!, url: '/supplier/orders', views: [whole(newOrder!), newOrder!.boxes.ship ? around(newOrder!, 960, newOrder!.boxes.ship.y + 16, 1150) : whole(newOrder!)], click: 'ship' }} right={{ shot: (buyerOrders ?? confirmed ?? newOrder)!, url: '/reseller/orders', views: [whole((buyerOrders ?? confirmed ?? newOrder)!)] }} />
    ),
  })

  scenes.push({ key: 'features', duration: s(5), render: () => <FeaturesScene /> })
  scenes.push({ key: 'outro', duration: s(3.5), render: () => <OutroScene /> })
  return scenes.filter((x): x is Scene => x !== null)
}
