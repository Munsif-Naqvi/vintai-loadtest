# Load testing VintAI

This kit measures how much traffic the **current** app and Supabase setup can take before it slows down or breaks. It simulates three kinds of traffic:

| Scenario | What a simulated person does |
|---|---|
| `live.mjs --role suppliers` | Goes live, sends the broadcast heartbeat every 15 s (as `BrowserBroadcaster` does), switches the item it's presenting every ~2 minutes |
| `live.mjs --role viewers` | Opens the watch page, joins the same 3 realtime channels the page joins, registers as a viewer, sends a heartbeat every 10 s, polls the viewer count every 7 s, and fetches the new listing and the upcoming list on every item switch |
| `browse.mjs` | Moves around the homepage, listings, search, listing pages, live discovery and suppliers, pausing 2–6 s between pages |
| `orders.mjs` | Buys through the real purchase action and the real Stripe webhook route, then checks every order ended in the right state, and that stock is never oversold |

**No video is sent or played.** Video goes from Cloudflare straight to the browser and never touches your servers, so the load a viewer puts on *your* system is the same without it. **Stripe and Cloudflare are replaced by a local mock** (`mocks/mock-services.mjs`), so a test costs nothing and touches no real account. OpenAI grading and Google address lookup are switched off.

Every script refuses to run unless `LOADTEST_CONFIRM_PROJECT_REF` matches the Supabase URL, and test accounts all use `@loadtest.vintai.invalid` addresses, so cleanup can never touch a real user.

---

## What the free plan will and won't tell you

Supabase's free plan has hard limits that a load test hits quickly. At the time of writing these are roughly **200 realtime connections at once**, **100 realtime messages per second**, a small shared database server, and low Auth rate limits. Check Supabase's pricing page for the current numbers.

Each viewer holds one realtime connection, so **on the free plan the viewer test will stop working at about 200 viewers, whatever the code does.** That's still worth running:

1. It proves the kit works against your project before you spend money.
2. It gives you the **free plan's real ceiling** for viewers, browsing and orders.
3. It shows how much database and request load each viewer and supplier causes. That tells you whether the code (heartbeats, polling) will be the next limit once the plan limit is gone.

To find out what a paid plan gets you, **upgrade only the test project for the day**, run the same steps again, then downgrade. Pro also lets you pick a larger database server (compute add-on), which Supabase bills by the hour, so a few hours of testing on a bigger size costs little. Check current billing before you do this.

---

## What you need

- A **new, separate Supabase project** for testing. Never your real one. Free accounts get two free projects.
- **For the free-plan test:** one machine runs the app, the mock and the load scripts. 200 viewers is light. **That machine must be close to the Supabase region**, the way Vercel's servers are in production. A laptop in another country adds a long round trip to every database call, and the test then measures that distance instead of your app. `scripts/preflight.mjs` (step 4) tells you whether yours is close enough. If it isn't, use a small cloud VM (4 vCPU / 8 GB) in the same region as the project.
- **For paid-plan tests at thousands of viewers:**
  - **App machine:** 1 cloud VM, 8+ vCPU, runs the app and the mock.
  - **Load machines:** 1–3 cloud VMs, 4 vCPU / 8 GB each. One load process carries about 2,000 simulated viewers using ~750 MB of memory, so 20,000 viewers is about 10 processes.
  - Put all of them in the same region as the Supabase project.
- Node 22 and this repo on each machine.

---

## Step 1 — Create and prepare the test project

1. Create a new project in the Supabase dashboard, in the region you'd use for real. Note its **project ref** (the `xxxx` in `https://xxxx.supabase.co`).
2. Apply this repo's database migrations to it:

   ```bash
   npx supabase login
   npx supabase link --project-ref <test-ref>
   npx supabase db push
   ```

   ⚠ `link` changes which project the CLI points at. Run `npx supabase link --project-ref <your-real-ref>` afterwards, or do this in a separate copy of the repo, so a later `db push` doesn't go to the wrong project.
3. In the test project's dashboard:
   - **Authentication → Rate Limits:** raise the sign-in limit. The login step signs in up to ~1,200 test accounts.
   - **Access token (JWT) expiry:** raise it to 4 hours (14400 s). The setting is under the project's Auth/JWT settings; its location changes between dashboard versions, so search for "JWT expiry". If you leave it at 1 hour, keep each test run under 50 minutes and re-run the login step before each one.

## Step 2 — Build and start the app against the test project

Use a **separate copy** of the repo for this, because `NEXT_PUBLIC_` values get baked into the build:

```bash
git clone <this repo> vintai-loadtest
```

```bash
cd vintai-loadtest
```

```bash
cp loadtest/app.env.example .env.local
```

Fill in the test project's URL and keys in `.env.local`. Leave the rest as it is: those values point Stripe and Cloudflare at the local mock. Then:

```bash
npm ci
```

```bash
npm run build
```

```bash
node loadtest/scripts/extract-actions.mjs
```

The last command records this build's server-action ids in `loadtest/out/actions.json`. **Run it again after every build.**

Start the mock and the app, each in its own terminal and leave them running:

```bash
node loadtest/mocks/mock-services.mjs
```

```bash
npm run start
```

For a port other than 3000, use `npm run start -- -p 4000`. Don't use `npm run dev`: development mode is many times slower and rejects the test's server actions.

**More app capacity:** one `npm run start` is a single Node process and uses one CPU core. On a bigger machine, start one per core on different ports (`PORT=3001 npm run start`, `PORT=3002 npm run start`, …) and list them all in `LOADTEST_APP_URL` (step 3). The scripts spread simulated people across them, so you don't need a load balancer.

If you use several app machines, build once and copy the whole folder, including `.next`, to each one so the server-action ids match. Run one mock per app machine.

## Step 3 — Configure, seed, sign in

On the machine that runs the load scripts:

```bash
cp loadtest/.env.loadtest.example loadtest/.env.loadtest
```

Fill it in:
- The test project's URL, anon key and service-role key.
- `LOADTEST_CONFIRM_PROJECT_REF=<test-ref>`.
- Your real project's ref as `LOADTEST_FORBIDDEN_PROJECT_REF`, as a second safety net.
- `LOADTEST_APP_URL`: the app server(s) from step 2.

Create the test accounts and listings. This is safe to re-run, and only adds what's missing:

```bash
node loadtest/scripts/seed.mjs --suppliers 1000 --buyers 500 --listings-per-supplier 10
```

Sign them in. This saves each one's session to `loadtest/out/sessions.json`. Re-run it before each test day; it skips sessions that are still valid:

```bash
node loadtest/scripts/login.mjs --suppliers 1000 --buyers 200
```

For the free-plan test, `--suppliers 50 --buyers 100` on both commands is plenty and much quicker.

If you run load scripts on more than one machine, copy the whole `loadtest/out/` folder from the first machine to the others.

## Step 4 — Run the tests

**Run the pre-flight check before every test session.** Fix anything it reports first:

```bash
node loadtest/scripts/preflight.mjs
```

It checks:
- that the app is the **production build** (`npm run start`, not `npm run dev`), and the same build `actions.json` came from (otherwise every server action fails with `HTTP 404`);
- that this machine is **close to the Supabase region**;
- that this machine's **clock** is correct.

**Then run a smoke test.** Every line in it should say PASS:

```bash
node loadtest/scenarios/live.mjs --role suppliers --suppliers 5 --duration 240
```

In a second terminal, about 10 seconds later:

```bash
node loadtest/scenarios/live.mjs --role viewers --viewers 20 --ramp 20 --duration 180
```

If the smoke test fails, the summary shows sample error messages. Fix that before going bigger.

### How to find a ceiling

Raise the load in steps, about 10 minutes per step, and stop after the first step that FAILS. **Your ceiling is the last step that passed.** Use `--label` so each result folder says what it was.

**Live sessions.** Hold suppliers steady and step up viewers. Then do the reverse: step up suppliers with a modest viewer count.

| Plan | Suppliers | Viewer steps |
|---|---|---|
| Free | 20 | 50 → 100 → 150 → 200 → 300 |
| Paid | 100 | 500 → 1,000 → 2,000 → 5,000 → 10,000 → 20,000 |
| Paid (supplier steps) | 100 → 300 → 1,000 | 2,000 |

Start the suppliers first, with a duration long enough to cover the viewers' ramp and run time plus a couple of minutes:

```bash
node loadtest/scenarios/live.mjs --role suppliers --suppliers 100 --duration 900 --label s100
```

Then the viewers, about 10 seconds later. Go up to ~2,000 viewers per process:

```bash
node loadtest/scenarios/live.mjs --role viewers --viewers 2000 --ramp 300 --duration 720 --label v2000
```

Past 2,000 viewers, run several viewer processes. On each load machine:

```bash
for i in 1 2 3; do node loadtest/scenarios/live.mjs --role viewers --viewers 2000 --ramp 300 --duration 720 --label v6000-p$i > viewers-$i.log 2>&1 & done; wait
```

Useful options:
- `--present-every 120`: seconds between item switches per supplier.
- `--logged-in-viewers 0.3`: share of viewers who are signed in. Signed-in requests cost an extra Supabase Auth call each.
- `--distribution popular|even`: `popular` sends most viewers to a few sessions, like a real marketplace. That's the hardest case for the per-session viewer table.
- Sessions end 60 minutes after they start (an app rule), so `--duration` is capped at 55 minutes.

**Browsing.** Step `--users` through 50 → 100 → 200 → 400 → 800:

```bash
node loadtest/scenarios/browse.mjs --users 200 --ramp 120 --duration 600 --label u200
```

**Orders.** Step `--orders-per-minute` through 30 → 60 → 120 → 300. For scale, 10,000 orders a month averages about 0.25 per minute, so even 30 per minute is a heavy peak:

```bash
node loadtest/scenarios/orders.mjs --orders-per-minute 60 --duration 600 --label o60
```

Then run the contention test, where every buyer fights over 3 listings with 10 bales each. It must report `stock never oversold: PASS`:

```bash
node loadtest/scenarios/orders.mjs --orders-per-minute 300 --duration 120 --hot-listings 3 --hot-stock 10 --label hot
```

## Step 5 — What to watch while it runs

- **The load script's terminal:** every 10 s it prints requests per second, response times (p50, p95) and error rates for each operation.
- **Supabase dashboard → Reports (Database, Realtime, API):**
  - database CPU and memory
  - number of database connections
  - realtime connections and messages per second
  - API requests and errors
- **The app machine:** `top` or `htop`. If the `next-server` processes sit at 100% CPU while Supabase is quiet, the app machine is the limit, not your architecture. Add processes or a bigger VM; on Vercel this layer adds capacity automatically.
- **The mock's terminal:** once a minute it prints how many Stripe and Cloudflare calls the app made. Watch the Cloudflare number: every watch-page load calls the Cloudflare API. At the time of writing Cloudflare's documented API limit is about 1,200 calls per 5 minutes per account token (check their current docs). If your viewer joins per minute come anywhere near that, a real launch would hit Cloudflare's limit long before Supabase's.
- **The load machine itself:** each line shows that machine's load average and memory. If it's maxed out, the test is measuring the load machine. Add another load machine.

## Step 6 — Reading the results

Each run writes `loadtest/results/<time>-<scenario>-<label>/`:
- `summary.json`: every operation's request count, p50, p95, p99, error rate and sample errors, plus the PASS/FAIL verdict.
- `timeline.csv`: the same numbers every 10 s. Open it in a spreadsheet to see exactly when response times started climbing.

A run **passes** when, for every operation:
- p95 response time is under 1 s (1.5 s for orders);
- errors are under 1%;
- live item-switch updates reach viewers within 2 s at p95;
- 99% of those updates arrive at all;
- 99% of viewers connect to realtime.

How to tell what broke:

| Symptom | Likely limit |
|---|---|
| Realtime joins fail or drop at a round number (~200 on Free) | **Plan limit** on realtime connections |
| Database CPU near 100%; viewer heartbeat and count times climbing | **Database**: presence writes (fix #1) or compute size |
| Errors mentioning connections or `too many clients` | **Database connection limit**: compute size or connection pooling |
| Supabase Auth errors (429) with signed-in viewers | **Auth rate limits**: every signed-in request checks the session with Supabase Auth |
| App machine CPU at 100%, Supabase calm | **Your test's app servers**, not the architecture |
| Load machine CPU or memory maxed | **The load machine**: add another one |

Write each step down as you go:

| Date | Plan / compute | Scenario | Step | Result | First thing that failed |
|---|---|---|---|---|---|

## Step 7 — Clean up

End any live sessions the test left running (always safe):

```bash
node loadtest/scripts/cleanup.mjs
```

Also delete the orders the test buyers created:

```bash
node loadtest/scripts/cleanup.mjs --delete-orders
```

Or simply delete the test project when you're done.

---

## What this does not test

- **Video delivery:** Cloudflare's job. It also costs per minute watched, so check that separately with a handful of real streams.
- **AI grading:** OpenAI calls and image uploads.
- **Going live through the app:** creating a Cloudflare live input. The test inserts live sessions directly. Suppliers go live a few times a day each, so this is low traffic.
- **Vercel's own scaling:** the app runs on your machines here. Vercel adds capacity on its own, so a limit you hit on the app machine isn't a limit you'd hit there.
- **Real browsers:** no page JavaScript runs. This measures the servers, not page speed on a phone.

## Where the current code is likely to give out first

Found by reading the code, to help you read the results:

1. **Viewer presence goes through the database.** Every viewer heartbeat (every 10 s) and count poll (every 7 s) is a server action plus a database function. Each of those functions also deletes stale viewers for that session. In a popular session, thousands of calls compete for the same rows.
2. **Every item switch sets off a burst.** When a supplier switches items, every viewer of that session calls two server actions at the same instant: 1,000 viewers means 2,000 requests in about a second.
3. **Every watch-page load calls the Cloudflare API** to look up the playback URL. See step 5.
4. **Signed-in requests check the session with Supabase Auth.** The app's middleware calls Supabase Auth on every request from a signed-in user, heartbeats included.
5. **Item switches reach viewers through `postgres_changes`.** Supabase checks each change against each subscribed viewer's permissions, which gets expensive with large audiences.
