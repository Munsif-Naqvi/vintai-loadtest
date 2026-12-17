# VintAI promo: design spec (autonomous mode)

Made with the video-shotcraft skill, in autonomous mode: every decision below
was taken by the agent and recorded here rather than confirmed stage by stage.

## 0. Product brief

**VintAI** is a live wholesale marketplace for used and vintage clothing bales
(UK and Europe, GBP only). Verified suppliers broadcast live, present one bale
at a time, and can run an AI grading check on camera; resellers watch and buy
at a fixed price with **Buy now**. No cart, no bidding.

- **Audience:** partners and early resellers/suppliers. The earlier promo in
  `demo/promo` ends on "Let's build it together.", so this is a pitch piece.
- **Core promise:** see the bale live, trust the grade, buy it in one tap.
- **Must show:** (F1) a marketplace of graded, priced bales from verified UK
  suppliers; (F2) suppliers going live and presenting a bale; (F3) the AI grade
  check, live, against the declared grade; (F4) Buy now, fixed price;
  (F5) orders landing with the supplier.

### Requirements to decisions

| Question | Decision | Why |
|---|---|---|
| Length / format | ~38 s, 1920×1080, 30 fps, English | Pitch length; desktop app |
| Data | All fictional: the demo kit's 5 UK suppliers, 17 bales and one buyer, plus one staged leather bale, live session, grade and two orders | No real customers; staged in a local Supabase |
| Photos | The user's `demo/photos` (Unsplash). `camera/back.jpg` is left out (third-party watermark). `sports-tees.jpg` stays only as a small grid card, never in close-up | Licence and trademark risk |
| Live video | No real stream exists here, so the camera photo (`camera/front.jpg`) is drawn into the player area of the real watch page | The player is the only part of the page that can't be captured |
| Supplier "Broadcast interrupted" banner | Hidden in captures | It only appears because no real stream runs locally |
| Audio | BGM from the skill's library + Freesound SFX; two masters (with/without BGM) | Skill rule 5 |

## 1. Visual direction

Three directions were considered:

1. **Linen & forest (chosen).** The app's own light world: white and linen
   surfaces, ink text, forest green for actions, gold for value, red only for
   live. Dark ink used as the "theatre" for the spotlight and live moments.
2. *Night market.* All-dark, neon red live accents. Rejected: VintAI is
   "white first"; a dark film would read as a different product.
3. *Paper & ink* (the Ink Press look). Rejected: cream paper and serif titles
   don't belong to VintAI.

### Tokens (from `src/app/globals.css` and `layout.tsx`)

| Token | Value | Use in the film |
|---|---|---|
| Ink | `#13201A` | Text, dark stages (spotlight, live) |
| Forest | `#1E4D36` | Action words, Buy now, rules |
| Forest tint | `#EEF4EF` | Quiet fills |
| Gold | `#D4A43A` | Value: price, "AI" in the wordmark, marker highlights |
| Gold ink | `#8A6414` | Gold text on white |
| Live red | `#D92D20` | Only for live: LIVE badge, "live" accent word |
| Linen | `#F6F6F2` | Title-card ground |
| Well | `#F3F3EF` | Patches |
| Machine green | `#22C55E` (the app's "AI verification" green) | Only for the AI's eye: scanline, brackets, labels |
| Headings | Bricolage Grotesque 700–800 | Wordmark, titles |
| Body | Instrument Sans 400–600 | Captions |
| Mono | Geist Mono | Counters, machine labels |

**Motion personality:** between *professional trust* and *friendly*: main
moves ~24f, entrance `bezier(0.25,0.46,0.45,0.94)`, landings that must bounce
use `y1 > 1` (≤1.04 overshoot); no handheld shake.

Styleframe: skipped as a separate HTML page. The brand system is strict and
already rendered in the app, and the frames come from real captures; the
first still-frame pass of each shot stands in for it.

## 2. Feature to shot mapping

| Feature | Card (variant) | Demo source |
|---|---|---|
| Brand | brand-ink-open | demos/typography/brand-ink-open/BrandInkOpen.tsx |
| F1 the atomic unit: one bale | spotlight-hero-card | demos/opening/spotlight-hero-card/SpotlightHeroCard.tsx |
| F1 the marketplace | deck-deal-flyin | demos/ui-entrance/deck-deal-flyin/DeckDealFlyin.tsx |
| Chapter breaths | paper-title-card (×2, reskinned to linen) | demos/typography/paper-title-card/PaperTitleCard.tsx |
| F2 live room | No card: PageCam push on the real watch page | assets/lib/PageCam.tsx |
| F3 AI grade | scanline-annotate-focus | demos/effects/scanline-annotate-focus/ScanlineAnnotateFocus.tsx |
| F4 Buy now | No card: PageCam + click + DigitRoll stock drop | assets/lib/DigitRoll.tsx |
| F5 orders | row-embed | demos/ui-entrance/row-embed/RowEmbed.tsx |
| Outro | outro-group-photo-launch | demos/outro/outro-group-photo-launch/OutroGroupPhotoLaunch.tsx |

Two shots have no card. Their risk is that they are untested motion; they
are kept simple (one camera move and one action each) and checked on stills.

## 3. Storyboard

| # | Time | Shot | Key motion |
|---|---|---|---|
| 1 | 0.0–3.5 | Brand open | Forest crosshair draws; "Vint" + gold "AI" stamp in letter by letter; kicker types "Live wholesale vintage · UK & Europe"; 1 s hold; rises away |
| 2 | 3.5–9.2 | Hero bale | Listings page goes dark; spotlight sweeps and locks on the leather-jacket bale; side push-in (2.2x so the whole card stays in frame); card rises, gold beam laps twice, reseats. Annotation: "Every bale, / *graded* & priced." |
| 3 | 9.2–14.2 | The marketplace | On dark forest felt, the 18 real bale cards deal from a pile into the listings page, faster and faster; the board lights up; camera rises to a runway view; "Bales from verified / UK suppliers." + counter "18 BALES · 5 SUPPLIERS" |
| 4 | 14.2–15.9 | Title card | "Then suppliers go ● live." (live red, pulsing dot); sub "Every bale shown on camera". The BGM drop lands here |
| 5 | 15.9–19.9 | Live room | Real watch page drifts in from a side angle and pushes to the player + "On screen now" panel; the camera feed sways like a handheld stream; LIVE badge pulses; watching 1 → 18 |
| 6 | 19.9–24.9 | AI grade | The supplier's feed in a 3:2 window; green scanline sweeps the jacket; brackets lock on collar, zips, elbows, pockets, cuffs with typed labels; status "VINTAI GRADING · CHECKS 05/05 → GRADE B · MATCHES DECLARED"; the real AI verification card drops into its slot |
| 7 | 24.9–26.7 | Title card | "Like the grade? / Buy now." (forest); sub "Straight from the live room" |
| 8 | 26.7–30.0 | Buy now | Push to the buy panel; cursor glides in and taps Buy now (press + ripple); Available 4 → 3 with a gold flash |
| 9 | 30.0–33.0 | Orders | Supplier's Orders page; six rows drop in and embed (gold seam), newest first; the leather order glows gold |
| 10 | 33.0–38.3 | Outro | Order row, bale card, AI card, item switch, a second bale, Buy now, the LIVE badge and the grading control fly in around the wordmark; crane, stage light, gold dust; "Source better vintage, live."; ~1.2 s hold, fade to ink |

Captions (bottom bar): shot 5 "Suppliers present each bale on camera.",
shot 6 "AI checks every bale against its declared grade." (shortened so it fits one 60px line),
shot 8 "Fixed price. No bidding. One tap.", shot 9 "Orders land with the
supplier, ready to ship." No caption on the brand open, title cards or outro.

## 4. Frame-level timeline

The single source of truth is `SHOTS` in `src/timeline.ts`.

| Shot | from | frames |
|---|---|---|
| open | 0 | 104 |
| hero | 104 | 172 |
| deal | 276 | 150 |
| title1 | 426 | 52 |
| live | 478 | 120 |
| grade | 598 | 150 |
| title2 | 748 | 52 |
| buy | 800 | 100 |
| orders | 900 | 90 |
| outro | 990 | 160 |

Total 1150 frames (38.3 s). Captions, SFX and the workbench manifest are all derived from it.

## 5. Sound

- BGM: `bgm-tech-house.mp3` (Mixkit, ~124 BPM) at 0.3, from frame 0. Its pre-drop gap
  ends at 14.25 s, on the "Then suppliers go live." card (14.2 s). Fade out over the last 40 frames.
- SFX: 14 CC0 Freesound previews in `public/audio/sfx/` (manifest + credits alongside).
  The cue table is `src/sound.ts`: each cue names the frame its peak should hit; the
  file's measured peak lag and the pipeline's output offset are subtracted (sound-design §4.6).
- Picked from metadata (source match, ratings, measured peak/RMS); not auditioned by ear.
- Two masters: `npm run render` (with BGM) and `npm run render:nobgm` (SFX only).


---

# Supplier tutorial: mobile browser

A calm walkthrough for new suppliers: what each screen is for and how to get
around. It is not a promo. It is 1080×1920 at 30 fps, about 3 min 54 s, with
captions only (no voiceover).

Agreed with the client:

- **Mobile browser, not an app.** The intro says "No app to install. Open
  VintAI in your phone's browser." and that an app is on its way. The phone
  shows a generic mobile browser: a status bar, an address bar with a neutral
  "VintAI" placeholder (no real domain), and a browser toolbar.
- **Scope.** Listings, Going live, Orders & settings. Sign-up and approval are
  out of scope.
- **Emails.** These appear only as notifications dropping in from the top of
  the screen: a new order (VNT-1006) while the supplier is on air, and the
  shipped update. A caption says every stage (placed, shipped, completed)
  emails both the supplier and the buyer.
- **No real camera.** The supplier's camera is a canvas showing jacket photos
  (`scripts/fake-media.js`).
- **Deliverables.** The full film, plus one cut per chapter:
  `SupplierMobile-ch1..3` (chapter card, beats, closing card).
- **Re-capture later.** Once the real mobile screens are built, re-run the
  capture. The beats, captions and timing stay as they are.

## How it is made

1. `demo/shotcraft/stage/tutorial-state.mjs` resets the local demo data. Northern Rag Co. ends up
   with no sessions, its seeded listings, and orders VNT-1001 to VNT-1005.
2. `scripts/capture-tutorial.mjs` drives the real app at 390×740 (3x) as
   Northern Rag Co. Every step is captured as page tiles plus the boxes of what
   gets tapped, in `src/tutorial/capture.json` and `public/tut/`. Locally there
   is no Cloudflare or OpenAI, so three server answers are stood in for:
   - Go Live Now: the session row is inserted directly.
   - The broadcast connection: faked, so the app reaches its own
     "Broadcasting" state.
   - The AI grade: the same result the promo shows.

   Everything else is the real app. That includes creating the listing,
   uploading photos, scheduling, presenting, the three grading captures, and
   marking the order shipped. Re-run it with `ONLY_CH3=1` to redo only
   chapter 3.
3. The beats are in `src/tutorial/script.ts`: state, caption, focus, tap,
   zoom, swap and notify. `src/tutorial/engine.ts` turns them into scroll and
   camera moves. `Phone.tsx` draws the phone and browser, and `Tutorial.tsx`
   draws the rest: captions, focus dimming, the tap ripple, notifications,
   chapter cards, progress and the outro.

## Sound

All sound is CC0 from Freesound (credits are in `public/audio/sfx/FREESOUND-CREDITS.md`):

- a soft click on every tap (fs-528561);
- a chime when an email notification lands (fs-380482);
- "Calm background Music" by Bertsz (fs-671900) at a low level, laid end to
  end every 98 s.

The `bgm: false` prop renders a version without music.

```bash
npx remotion render src/index.ts SupplierMobile out/vintai-supplier-mobile.mp4
npx remotion render src/index.ts SupplierMobile-ch1 out/vintai-supplier-mobile-ch1.mp4
```

# Reseller tutorial: mobile browser

The same format as the supplier tutorial (same engine, phone, captions, sound),
for resellers: 1080×1920, about 3 min 32 s, captions only. Compositions are
`ResellerMobile` and `ResellerMobile-ch1..3`.

Agreed with the client:

- **Chapters.** Finding bales (listings, filters, a listing's page,
  suppliers); Watching live and buying (join a session, the AI grade, Buy now,
  checkout, the order email); Your orders (status, the shipped email, Mark as
  Completed, reviews).
- **Payment.** The real shipping form is filled and Continue to Payment is
  tapped, then it cuts to the real "Order confirmed" page. A caption says card
  payment is handled securely by Stripe. No payment screen is mocked up.
- **Reviews.** After completing the order, the reseller rates the listing and
  the supplier and posts the review.
- **Emails.** Notifications for the order confirmed (with receipt), shipped and
  completed, and a caption that every stage emails the buyer.

## How it is made

1. `stage/reseller-state.mjs` (run from `demo/`, after the supplier capture)
   resets Rewind Vintage Store's orders and reviews. It leaves VNT-1007
   (Completed) and VNT-1008 (Shipped). It also puts Northern Rag Co. live,
   presenting the leather bale (the session and presentation ids are fixed, so
   cached pages keep pointing at them), already graded B (Match), and
   publishes that grade to the live room.
2. `scripts/capture-reseller.mjs` drives the real app at 390×740 (3x) as
   Rewind Vintage Store and writes `src/tutorial/capture-reseller.json` and
   `public/tut-res/`.
   - The live video is a jacket photo laid over the player.
   - Locally there is no Stripe, so after Continue to Payment the order
     (VNT-1009) is recorded as Paid in the database, and the supplier
     shipping it is a database update.
   - Mark as Completed and posting the review are the real app.
   - A bar pinned to the bottom of the screen (Buy now on phones) is saved
     on its own, as the state's `foot`, and drawn fixed at the bottom of the
     screen. Marks inside it are `fixed` (screen coordinates).
3. The beats are in `src/tutorial/script-reseller.ts`. `src/tutorial/guides.ts`
   holds each guide: its captures, chapters, email texts, intro label and
   outro lines. `Tutorial` takes a `guide` prop (`supplier` or `reseller`).

If the next.js fetch cache shows stale listings or sessions, delete
`.next/cache/fetch-cache` and `.next/dev/cache/fetch-cache` and restart the dev
server.

```bash
npx remotion render src/index.ts ResellerMobile out/vintai-reseller-mobile.mp4
npx remotion render src/index.ts ResellerMobile-ch1 out/vintai-reseller-mobile-ch1.mp4
```
