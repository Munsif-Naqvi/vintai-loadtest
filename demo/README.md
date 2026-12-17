# VintAI partner demo

**Promo video (recommended):** `npm run capture`, then see [`promo/README.md`](promo/README.md). The rest of this file is the live two-window demo (`npm run take`).

Plays a 75–90 second demo on your screen: two windows side by side, **supplier on the left, buyer on the right**, with captions drawn on the page. You record your screen while it runs. No filming and no editing beyond trimming the start and end.

What it shows, all for real against the app:

1. Both sides of the marketplace (supplier listings, buyer home page)
2. The supplier goes live; the buyer joins the stream
3. The supplier presents a bale; it appears on the buyer's screen
4. AI grading from three frames of the live feed; the result shows up for the buyer
5. The buyer uses Buy Now and pays with a Stripe test card
6. The order lands with the supplier, who marks it shipped; the buyer sees it

The supplier's "camera" is a set of photos (with a slow pan), so you don't need a real bale or a webcam.

## What you need

- The app running against a **test/demo** Supabase project (never production), with these working in it: Stripe **test mode** plus the webhook (`stripe listen` if running locally), Cloudflare Stream, the live-rooms Worker, and an OpenAI key for grading.
- Node 22.
- Photos (any JPGs; see below).

## 1. Install

```bash
cd demo
npm install
npx playwright install chromium
cp .env.demo.example .env.demo
```

Fill in `.env.demo`: the demo project's URL and service-role key, its ref in `DEMO_CONFIRM_PROJECT_REF`, and `DEMO_APP_URL` (where the app runs).

## 2. Photos

`npm run photos` downloads free Unsplash photos for everything below. Check them and swap any you don't like.

Put JPGs in `demo/photos/`. Missing photos don't break anything; that listing just has no image.

- **Listings:** `photos/<key>.jpg`, optionally `<key>-2.jpg`, `<key>-3.jpg`. The keys are in `data.mjs` (for example `carhartt-jackets.jpg`, `levis-denim.jpg`). The hero listing, `carhartt-jackets`, matters most.
- **Camera:** `photos/camera/bale.jpg` (shown while live), and `front.jpg`, `detail.jpg`, `back.jpg` (the three AI grading shots). For a clean grading result, use clear photos of one jacket: the full front, a close-up of the fabric, and the full back.

Landscape photos work best for the camera (they fill a 16:9 frame).

## 3. Seed

If you're using the load-test Supabase project, hide the load-test data first so only the demo data shows (wait about a minute afterwards for the app's cache to refresh):

```bash
npm run hide-loadtest
```

It archives the `@loadtest.vintai.invalid` listings and takes those suppliers out of the directory. When you're done recording, `npm run restore-loadtest` puts back exactly what it changed.

Then add the demo data:

```bash
npm run seed
```

Creates 5 fictional UK suppliers, 18 listings and one buyer (`buyer@demo.vintai.invalid`). Safe to re-run. Accounts are written to `demo/out/accounts.json`.

## 4. Record

Before each take, restore stock and close leftover live sessions, then start the demo:

```bash
npm run take
```

1. Two windows open and sign in. A title card shows on both.
2. Start your screen recorder. Windows 11: Snipping Tool (Win+Shift+R, drag over the whole screen). Or OBS Studio with a Display Capture source. (Win+Alt+R only records one window, so it won't catch both sides.) Mac: Cmd+Shift+5, record the entire screen.
3. Press Enter in the terminal. The demo plays on its own (about 90 seconds; AI grading takes the longest).
4. When the end card shows, stop recording and press Enter to close.

Options:

- `--screen 1536x816` sets the space the two windows share. Default is 1920x1080. On Windows, divide your resolution by the display scale (Settings > Display > Scale): 1920x1080 at 125% is 1536x864. Take about 50 off the height for the taskbar, or set the taskbar to auto-hide. Use it like `npm run take -- --screen 1536x816`.
- `--no-grading` skips the AI grading step.

If a step fails, the windows stay open and screenshots are saved to `demo/out/`.

## Tips

- Hide the dock/taskbar and notifications (Do Not Disturb) before recording.
- Do one dry run first: it warms up the app so the recorded take is snappier.
- Trim the start and end in QuickTime (Edit > Trim) or the Windows Photos app.
