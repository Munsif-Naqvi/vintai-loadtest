# VintAI promo v6, video-shotcraft spec

**Mode:** autonomous free creation (user chose "I decide, keep our story"). Story and real screenshots kept from v5.

## Brief
- **Product:** VintAI, a UK wholesale vintage clothing marketplace. Suppliers sell bales (lots of 20 to 70 pieces) live on camera; resellers (buyers) watch and buy at a fixed price; AI grading checks the bale on camera.
- **Audience:** one potential partner who is established in UK wholesale vintage. Goal: understand how both sides work together in under a minute.
- **Must show:** listings with grade and price per piece; supplier goes live; reseller joins the live stream; supplier presents a bale; AI grading result; Buy now with live stock dropping; checkout; ship and track.
- **Hero:** the live buy panel (price, stock, Buy now on the bale that is on camera).
- **Voiceover:** British English VO will be added later, so captions carry the story for now.
- **Data:** every screen is a real Playwright capture of the load-test app (test Stripe, seeded suppliers and photos). The AI grade shown is what the AI actually returned (Grade B, matches declared B, 90%). Stock 12 → 11 is real (before and after the purchase). No faked numbers.

## Visual tokens
- App's own fonts: Bricolage Grotesque (headings), Instrument Sans (body).
- Colours: green #1e4d36, deep green #123324, ink #13201a, cream #f6f3ec, amber #d4a43a (accent, rings, underline), live red #d9412b.
- Stages: deep-green theatre with vignette + grain for brand/hero/outro/wall; cream paper for title cards.
- Captions 56px Bricolage on a deep-green pill; side chip (Supplier amber / Reseller green) 32px above it.
- Motion: snappy ease-out entries, soft in-out camera, one overshoot on lifts. No handheld shake. Hard cuts; FlashCut only into the hero and the outro.

## Feature → shot card map
| # | Shot | Card | Feature |
|---|---|---|---|
| 1 | Brand open, 90f | single-hero opening (wordmark letterpress + sweep) | brand |
| 2 | Hero, 172f | spotlight-hero-card | live buy panel |
| 3 | Title, 55f | paper-title-card ("verified") | suppliers |
| 4 | Listing wall, 135f | page-waterfall-wall | 16 real listing cards |
| 5 | Listing detail, 120f | slow PageCam push + rings | grade, price per piece |
| 6 | Title, 55f | paper-title-card ("live.") | chapter |
| 7 | Supplier goes live, 120f | cursor-flyover | Go Live Now |
| 8 | Reseller joins, 120f | cursor-flyover | Live now → watching |
| 9 | Supplier presents, 120f | cursor-flyover | Present next bale |
| 10 | AI grading, 150f | scan-bracket-sweep | grading capture → result |
| 11 | Buy now, 132f | cursor-flyover + crash-zoom-punch | stock 12 → 11 |
| 12 | Checkout, 105f | cursor-flyover | order confirmed |
| 13 | Ship and track, 135f | cursor-flyover | supplier ships; reseller order list |
| 14 | Outro, 150f | outro-group-photo-launch | wordmark + "Let's build it together." |

Total 1659f at 30fps = 55.3s. 

## SFX
Freesound is unreachable from both the container and the user's PC, so the SFX are synthesised deterministically (`scripts/synth-sfx.py`): click, swish, whoosh, impact, chime, scan, riser. Central table in `src/v6/PromoV6.tsx` (`SFX`). No music bed (VO later).

## Known gaps (agreed with the user)
- The Live now card has no thumbnail (app feature gap).
- The camera feed shows the same leather jacket photo for different bales.

## Build
- Textures: `node scripts/prepare-v6.mjs <shots dir>` → 2x JPEG pages (≤4080px tall) and 2x cutouts in `public/v6`.
- Stills: `node scripts/stills-v6.mjs <frames…>`.
- Render: `npx remotion render src/index.ts PromoV6 out.mp4 --gl=swangle --concurrency=1` (concurrency 2 gives broken alternate frames on the wall and outro).

## Music (v6.2)
"House Vibez" by Lily J, from the video-shotcraft skill's bundled BGM (Mixkit Stock Music Free License: commercial use, no attribution required; source https://assets.mixkit.co/music/745/745.mp3). Bed at volume 0.2 with a 20f fade-in and 60f fade-out. The music-free cut renders with `--props='{"bgm":false}'`. Delivery is loudness-normalised afterwards: `ffmpeg -i in.mp4 -c:v copy -af loudnorm=I=-16:TP=-1.5:LRA=11 -c:a aac -b:a 192k out.mp4` (≈ -15 LUFS).
