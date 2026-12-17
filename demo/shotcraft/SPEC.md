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
| 1 | 0.0–3.0 | Brand open | Forest crosshair draws; "Vint" + gold "AI" stamp in letter by letter; kicker types "Live wholesale vintage · UK & Europe"; 1 s hold; rises away |
| 2 | 3.0–8.7 | Hero bale | Listings page goes dark; spotlight sweeps and locks on the leather-jacket bale; side push-in; card rises, gold beam laps twice, reseats. Annotation: "Every bale, / *graded* & priced." |
| 3 | 8.7–13.7 | The marketplace | A stack of bale cards deals into the listings grid, faster and faster; camera rises to a runway view; tagline "Bales from verified UK suppliers." + counter "18 bales · 5 suppliers" |
| 4 | 13.7–15.4 | Title card | "Then suppliers go *live*." (accent: live red) |
| 5 | 15.4–19.4 | Live room | Real watch page; camera pushes from the full page to the player and "On screen now"; LIVE badge; the camera picture in the player |
| 6 | 19.4–24.4 | AI grade | Push into the player; green scanline sweeps the jacket; brackets lock on collar, zip, pockets, cuffs, hem with typed labels; status "VINTAI GRADING 05/05 → GRADE B · MATCHES DECLARED"; the real AI verification card drops into its slot |
| 7 | 24.4–26.1 | Title card | "Like the grade? *Buy now.*" |
| 8 | 26.1–29.4 | Buy now | Push to the buy panel; cursor taps Buy now (press); Available 4 → 3 rolls; caption |
| 9 | 29.4–32.4 | Orders | Supplier's Orders page; order rows drop in and embed, newest first; forest seam flash |
| 10 | 32.4–38.2 | Outro | Bale card, LIVE badge, AI card, Buy now button, order row and the "Switch presentation" list fly in around the wordmark; crane, stage light, gold dust; "Source better vintage, live."; 1 s hold |

Captions (bottom bar): shot 5 "Suppliers present each bale on camera.",
shot 6 "VintAI checks the grade, live, against what the supplier declared.",
shot 8 "Fixed price. No bidding. One tap.", shot 9 "Orders land with the
supplier, ready to ship." No caption on the brand open, title cards or outro.

## 4. Frame-level timeline

The single source of truth is `SHOTS` in `src/timeline.ts`.
