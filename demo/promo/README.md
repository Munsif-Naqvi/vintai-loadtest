# VintAI promo video

A ~60 second motion-graphics promo built with [Remotion](https://www.remotion.dev) (React → MP4) from the screenshots `npm run capture` takes.

```bash
cd demo
npm run capture        # resets demo data, walks the flow, saves demo/out/shots
cd promo
npm install
npm run studio         # preview in the browser, scrub the timeline
npm run render         # writes promo/out/vintai-promo.mp4
```

- The beats, headlines and timings are in `src/storyboard.tsx`; fonts and colours (the app's own) in `src/theme.ts`.
- A beat whose screenshot is missing is skipped, so `node capture.mjs --no-grading` gives a shorter video without the AI grading part.
- Music: add an `<Audio src={staticFile('music.mp3')} />` in `src/Promo.tsx` and put the file in `public/`.

## End card

The last scene shows "Let's build it together." To add a website or email
under it, set `CTA.contact` in `src/theme.ts` and render again.
