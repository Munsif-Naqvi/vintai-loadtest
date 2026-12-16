import React from 'react'
import { BrowserScene, FanScene, FeaturesScene, IntroScene, OutroScene, SplitScene } from './scenes'
import { focus, type Manifest, scroll, scrollToPart, type Shot, whole } from './shots'

export type Scene = { key: string; duration: number; render: (duration: number) => React.ReactNode }

const s = (seconds: number) => Math.round(seconds * 30)

// The promo, beat by beat. A beat whose screenshot is missing (for example
// grading skipped with --no-grading) is left out and the video gets shorter.
export function storyboard(m: Manifest): Scene[] {
  const by = (prefix: string): Shot | undefined => m.shots.find((x) => x.id.startsWith(prefix))
  const scenes: (Scene | null)[] = []
  const add = (needs: (Shot | undefined)[], scene: Scene) => scenes.push(needs.every(Boolean) ? scene : null)

  const home = by('01'), listings = by('02'), suppliers = by('03'), listing = by('04')
  const supDash = by('05'), supListings = by('06'), goLive = by('07'), supLive = by('08')
  const liveNow = by('09'), watching = by('10'), presenting = by('11'), buyerItem = by('12')
  const capture = by('13'), gradeStart = by('14'), supResult = by('15'), buyerResult = by('16')
  const checkout = by('17'), payment = by('18'), confirmed = by('19')
  const newOrder = by('20'), shipped = by('21'), buyerOrders = by('22')

  scenes.push({ key: 'intro', duration: s(4), render: () => <IntroScene /> })

  add([home], {
    key: 'home',
    duration: s(5),
    render: (d) => (
      <BrowserScene duration={d} kicker="For resellers" text="Bales from verified UK suppliers." pane={{ shot: home!, url: '/', views: [whole(home!), home!.boxes.hero ? scrollToPart(home!, 'hero') : scroll(home!, 0.4)] }} />
    ),
  })

  add([listings, suppliers, listing], {
    key: 'fan',
    duration: s(3.5),
    render: (d) => (
      <FanScene duration={d} kicker="Browse" text="Search by brand, category and grade." shots={[{ shot: listings!, url: '/listings' }, { shot: listing!, url: '/listings/…' }, { shot: suppliers!, url: '/suppliers' }]} />
    ),
  })

  add([supListings ?? supDash], {
    key: 'supplier-listings',
    duration: s(4.5),
    render: (d) => {
      const shot = (supListings ?? supDash)!
      return <BrowserScene duration={d} kicker="For suppliers" text="List bales with photos, price and grade." pane={{ shot, url: '/supplier/listings', views: [whole(shot), shot.boxes.hero ? focus(shot, 'hero', { minW: 1300 }) : scroll(shot, 0.3)] }} />
    },
  })

  add([goLive, supLive], {
    key: 'go-live',
    duration: s(5),
    render: (d) => (
      <BrowserScene duration={d} kicker="Live selling" text="Go live in one click." pane={{ shot: goLive!, url: '/supplier/live-sessions', views: [whole(goLive!), focus(goLive!, 'form', { minW: 1100 }), focus(goLive!, 'button', { minW: 900 })], highlight: 'button' }} />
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
      <SplitScene duration={d} live kicker="Present any bale" text="Price, grade and stock appear for every viewer." left={{ shot: presenting!, url: '/present', views: [whole(presenting!), focus(presenting!, 'active', { minW: 1100 })], highlight: 'active' }} right={{ shot: buyerItem!, url: '/live/…/watch', views: [whole(buyerItem!), focus(buyerItem!, 'item', { minW: 1100, pad: 2.6 })], highlight: 'item' }} />
    ),
  })

  add([capture], {
    key: 'capture',
    duration: s(4),
    render: (d) => (
      <BrowserScene duration={d} live kicker="AI grade check" text="Three photos, straight from the live feed." pane={{ shot: capture!, url: '/present', views: [whole(capture!), capture!.boxes.panel ? focus(capture!, 'panel', { minW: 1200, pad: 4 }) : focus(capture!, 'video')], highlight: 'panel' }} />
    ),
  })

  add([supResult, buyerResult], {
    key: 'grade',
    duration: s(6),
    render: (d) => (
      <SplitScene duration={d} live kicker="AI grade check" text="The verified grade is shown to every buyer." left={{ shot: supResult!, url: '/present', views: [whole(supResult!), focus(supResult!, 'result', { minW: 900, pad: 1.5 })], highlight: 'result' }} right={{ shot: buyerResult!, url: '/live/…/watch', views: [whole(buyerResult!), focus(buyerResult!, 'result', { minW: 900, pad: 1.5 })], highlight: 'result' }} />
    ),
  })
  // Without the grading result shots, still show that grading started.
  if (!supResult && gradeStart) {
    scenes.push({ key: 'grade-start', duration: s(4), render: (d) => <BrowserScene duration={d} live kicker="AI grade check" text="Buyers watch the grade being checked." pane={{ shot: gradeStart, url: '/live/…/watch', views: [whole(gradeStart)] }} /> })
  }

  add([buyerItem], {
    key: 'buy',
    duration: s(3.5),
    render: (d) => (
      <BrowserScene duration={d} live kicker="Buy Now" text="Fixed price. No bidding, no waiting." pane={{ shot: buyerItem!, url: '/live/…/watch', views: [focus(buyerItem!, 'item', { minW: 1300, pad: 2.6 }), focus(buyerItem!, 'buy', { minW: 900, pad: 3 })], highlight: 'buy' }} />
    ),
  })

  add([checkout], {
    key: 'checkout',
    duration: s(3.5),
    render: (d) => <BrowserScene duration={d} kicker="Checkout" text="Shipping details, then a secure payment." pane={{ shot: checkout!, url: '/checkout', views: [whole(checkout!), focus(checkout!, 'form', { minW: 1200, pad: 1.3 })] }} />,
  })

  add([payment ?? confirmed], {
    key: 'payment',
    duration: s(3),
    render: (d) => {
      const shot = (payment ?? confirmed)!
      return <BrowserScene duration={d} kicker="Checkout" text="Paid in seconds, by card." pane={{ shot, url: '/checkout', views: [whole(shot), shot.boxes.pay ? focus(shot, 'pay', { minW: 1100, pad: 3 }) : whole(shot)], highlight: shot.boxes.pay ? 'pay' : undefined }} />
    },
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
      <SplitScene duration={d} kicker="Orders" text="The supplier ships. The buyer tracks it." left={{ shot: (shipped ?? newOrder)!, url: '/supplier/orders', views: [whole(newOrder!), focus(newOrder!, 'order', { minW: 1300, pad: 1.2 })], highlight: shipped ? undefined : 'ship' }} right={{ shot: (buyerOrders ?? confirmed ?? newOrder)!, url: '/reseller/orders', views: [whole((buyerOrders ?? confirmed ?? newOrder)!)] }} />
    ),
  })

  scenes.push({ key: 'features', duration: s(5), render: () => <FeaturesScene /> })
  scenes.push({ key: 'outro', duration: s(3.5), render: () => <OutroScene /> })
  return scenes.filter((x): x is Scene => x !== null)
}
