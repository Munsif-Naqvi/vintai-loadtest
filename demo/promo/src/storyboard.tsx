import React from 'react'
import { BrowserScene, ChapterScene, FeaturesScene, IntroScene, OutroScene, SplitScene, TeaserScene } from './scenes'
import { around, cover, down, focus, type Manifest, type Shot, whole } from './shots'

// enter: how the scene comes in. 'slide' pushes the previous scene out (no
// cross-dissolve, so two screens never overlap); 'cut' is a hard cut.
export type Scene = { key: string; duration: number; enter?: 'slide' | 'cut'; render: (duration: number) => React.ReactNode }

const s = (seconds: number) => Math.round(seconds * 30)

// The promo, beat by beat. Feature scenes open with their title for ~1.1 s
// (INTRO) before the screen. A beat whose screenshot is missing is left out.
// Every click leads to the page it opens (Pane.after), so cause and effect
// stay on screen. Live selling is its own dark chapter, the longest part.
export function storyboard(m: Manifest): Scene[] {
  const by = (prefix: string): Shot | undefined => m.shots.find((x) => x.id.startsWith(prefix))
  const scenes: (Scene | null)[] = []
  const add = (needs: (Shot | undefined)[], scene: Scene) => scenes.push(needs.every(Boolean) ? scene : null)

  const listings = by('02'), listing = by('04')
  const supDash = by('05'), supListings = by('06'), goLive = by('07'), supLive = by('08')
  const liveNow = by('09'), watching = by('10'), presenting = by('11'), buyerItem = by('12')
  const gradeStart = by('14'), supResult = by('15'), buyerResult = by('16')
  const checkout = by('17'), confirmed = by('19-'), stockAfter = by('19b')
  const newOrder = by('20'), shipped = by('21'), buyerOrders = by('22')

  // Video plus the panel beside it, so the sidebar is never cropped away.
  // Always spans the app's content column (408–1512), whatever boxes exist.
  const stream = (x: Shot) => {
    const v = cover(x, ['video', 'active', 'item', 'buy', 'presentHero', 'status'], { minW: 1130 })
    const w = Math.max(v.w, 1130)
    return around(x, x.page.w / 2, v.y + (v.w * 9) / 16 / 2, w)
  }

  scenes.push({ key: 'intro', duration: s(2.8), render: () => <IntroScene /> })
  add([buyerItem], {
    key: 'teaser',
    duration: s(3.5),
    enter: 'cut',
    render: (d) => <TeaserScene duration={d} shot={buyerItem!} from={stream(buyerItem!)} to={(() => { const v = stream(buyerItem!); return around(buyerItem!, v.x + v.w / 2, v.y + (v.w * 9) / 32, v.w * 0.92) })()} />,
  })

  // Marketplace ---------------------------------------------------------------
  add([listings], {
    key: 'listings',
    duration: s(4),
    enter: 'cut',
    render: (d) => <BrowserScene duration={d} kicker="For resellers" text="Bales from verified UK suppliers." pane={{ shot: listings!, url: '/listings', views: [whole(listings!), down(listings!, 330)] }} />,
  })
  add([listing], {
    key: 'listing',
    duration: s(4),
    render: (d) => (
      <BrowserScene
        duration={d}
        kicker="Every bale"
        text="Photos, grade, price and supplier."
        pane={{ shot: listing!, url: '/listings/…', views: [whole(listing!), cover(listing!, ['title', 'buy'], { minW: 760, pad: 1.25 })], highlight: 'title' }}
      />
    ),
  })
  add([supListings ?? supDash], {
    key: 'supplier-listings',
    duration: s(3.8),
    render: (d) => {
      const shot = (supListings ?? supDash)!
      // Zoom stays wide enough to keep the status and action columns in frame.
      return <BrowserScene duration={d} kicker="For suppliers" text="Manage every bale in one place." pane={{ shot, url: '/supplier/listings', views: [whole(shot), shot.boxes.hero ? around(shot, shot.page.w / 2, shot.boxes.hero.y, 1140) : down(shot, 200)] }} />
    },
  })

  // Live selling --------------------------------------------------------------
  scenes.push({ key: 'live-chapter', duration: s(1.5), enter: 'cut', render: (d) => <ChapterScene duration={d} live text="Then go live." /> })

  // Click Go Live, and the broadcast is running.
  add([goLive, supLive], {
    key: 'go-live',
    duration: s(5),
    enter: 'cut',
    render: (d) => (
      <BrowserScene
        dark
        live
        duration={d}
        kicker="Suppliers"
        text="Go live in one click."
        pane={{ shot: goLive!, url: '/supplier/live-sessions', views: [focus(goLive!, 'form', { minW: 1100, pad: 1.05 })], click: 'button', after: { shot: supLive!, view: stream(supLive!), highlight: 'status' } }}
      />
    ),
  })
  // Click the session on the Live page, and the stream opens.
  add([liveNow, watching], {
    key: 'discover',
    duration: s(5.5),
    render: (d) => (
      <BrowserScene
        dark
        live
        duration={d}
        kicker="Buyers"
        text="Buyers tap in from the Live page."
        pane={{ shot: liveNow!, url: '/live', views: [focus(liveNow!, 'card', { minW: 1000, pad: 1.6 })], click: 'card', after: { shot: watching!, start: whole(watching!), view: stream(watching!) } }}
      />
    ),
  })
  // Supplier switches bale; the buyer's screen follows a beat later.
  if (supLive?.boxes.presentHero && watching && presenting && buyerItem) {
    scenes.push({
      key: 'present',
      duration: s(7),
      render: (d) => (
        <SplitScene
          dark
          live
          duration={d}
          kicker="Present any bale"
          text="Switch bales. Every buyer sees it."
          left={{ shot: supLive!, url: '/present', views: [stream(supLive!)], click: 'presentHero', after: { shot: presenting!, highlight: 'active' } }}
          right={{ shot: watching!, url: '/live/…/watch', views: [stream(watching!)], after: { shot: buyerItem!, highlight: 'item', lag: 14 } }}
        />
      ),
    })
  }
  // The supplier captures the frames and the result comes back; buyers see the
  // grade arrive on their own screen a beat later.
  const gradeCapture = by('13')
  add([supResult, gradeStart ?? buyerResult], {
    key: 'grade',
    duration: s(6.5),
    render: (d) => {
      const r = supResult!.boxes.result
      const resultView = r ? around(supResult!, r.x + r.w / 2 - 120, r.y + 170, 760) : stream(supResult!)
      const before = gradeStart ?? buyerResult!
      const after = buyerResult && buyerResult !== before ? buyerResult : undefined
      const left = gradeCapture?.boxes.panel
        ? { shot: gradeCapture, url: '/present', views: [stream(gradeCapture)], click: 'panel', after: { shot: supResult!, view: resultView, highlight: 'result' } }
        : { shot: supResult!, url: '/present', views: [stream(supResult!), resultView], highlight: 'result' }
      const right = { shot: before, url: '/live/…/watch', views: [stream(before)], after: after ? { shot: after, highlight: after.boxes.result ? 'result' : undefined, lag: 16 } : undefined }
      return <SplitScene dark live duration={d} kicker="AI grade check" text="AI checks the grade, live on camera." left={left} right={right} />
    },
  })
  // Buy Now, and the stock drops for everyone in the room. (The after shot is
  // the same room once the purchase has gone through.)
  add([buyerItem], {
    key: 'buy',
    duration: s(4.5),
    render: (d) => (
      <BrowserScene dark live duration={d} kicker="Buy Now" text="Fixed price. No bidding." pane={{ shot: buyerItem!, url: '/live/…/watch', views: [stream(buyerItem!)], click: 'buy', after: stockAfter ? { shot: stockAfter, view: focus(stockAfter, 'stock', { minW: 820, pad: 3 }), highlight: 'stock', lag: 4 } : undefined }} />
    ),
  })

  // Checkout and orders -------------------------------------------------------
  add([checkout, confirmed], {
    key: 'checkout',
    duration: s(3.5),
    enter: 'cut',
    render: (d) => (
      <BrowserScene duration={d} kicker="Checkout" text="Checkout in seconds." pane={{ shot: checkout!, url: '/checkout', views: [checkout!.boxes.next ? around(checkout!, checkout!.page.w / 2, checkout!.boxes.next.y - 190, 1220) : whole(checkout!)], click: 'next', after: { shot: confirmed!, start: whole(confirmed!), view: focus(confirmed!, 'confirmed', { minW: 1000, pad: 2.6 }), highlight: 'confirmed' } }} />
    ),
  })
  add([newOrder], {
    key: 'order',
    duration: s(5),
    enter: 'cut',
    render: (d) => {
      const right = (buyerOrders ?? confirmed ?? newOrder)!
      const ship = newOrder!.boxes.ship
      return (
        <SplitScene
          duration={d}
          kicker="Orders"
          text="Supplier ships. Buyer tracks."
          left={{ shot: newOrder!, url: '/supplier/orders', views: [ship ? around(newOrder!, 960, ship.y + 16, 1150) : whole(newOrder!)], click: 'ship', after: shipped ? { shot: shipped, highlight: 'shipped' } : undefined }}
          right={{ shot: right, url: '/reseller/orders', views: [right.boxes.order ? cover(right, ['order', 'status'], { minW: 1150 }) : whole(right)], highlight: right.boxes.status ? 'status' : undefined }}
        />
      )
    },
  })

  scenes.push({ key: 'features', duration: s(4.5), enter: 'cut', render: () => <FeaturesScene /> })
  scenes.push({ key: 'outro', duration: s(4), render: () => <OutroScene /> })
  return scenes.filter((x): x is Scene => x !== null)
}
