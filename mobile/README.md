# VintAI Mobile

The VintAI mobile app: a React Native + Expo client for suppliers and resellers. It is a second client of the existing VintAI platform, not a separate implementation of it. The web app (repository root) remains the primary product interface and the owner of every business rule.

> **Status: backend done (M1); app not started.** The server side is implemented and tested: the Bearer auth helper, the shared core functions, and all 14 `/api/mobile/*` routes (see [`docs/mobile/api-contract.md`](../docs/mobile/api-contract.md)). No mobile application code, dependencies or native project exist yet. Everything described here as the mobile stack is the approved design, not working software, and native work starts only after M0. Read [`docs/mobile/`](../docs/mobile/) before writing any mobile code.

Statements in the mobile docs are tagged:

- **[V]** verified against this repository or the pinned package source.
- **[P]** approved planned design, not yet implemented.
- **[A]** assumption that still needs validation (usually on real devices).

## Relationship to the Web App and Backend

- **One backend.** [V] Supabase (Postgres, Auth, RLS, Storage, Realtime), Cloudflare Stream, Stripe, OpenAI and Google Geocoding are already integrated through the Next.js app in `src/`. [P] Mobile adds no second backend and no new database.
- **Business logic stays where it is.** [V] Today it lives in Next.js Server Actions (`src/features/*/actions/`), Postgres RPCs and RLS policies (`supabase/migrations/`). [P] Mobile reaches the logic that needs server-side secrets through new Bearer-authenticated `/api/mobile/*` route handlers. Those handlers call the same shared server "core" functions the Server Actions will call. Mobile never reimplements a business rule.
- **Separate UI.** [V] The web UI is React DOM + Tailwind + `@base-ui/react`. [P] Mobile screens are rebuilt with React Native components.

See [`docs/mobile/architecture.md`](../docs/mobile/architecture.md) for the full picture.

## Technology Stack (planned)

[P] React Native on Expo **development builds**, Expo Router, `@supabase/supabase-js`, `react-native-webrtc` (WHIP publish / WHEP playback against the existing Cloudflare Stream setup), `@stripe/stripe-react-native` (PaymentSheet over the existing manual-capture PaymentIntent flow), a small custom native module for AI-grading frame capture, plus Zod and the platform-independent shared modules from `src/`.

Exact pinned versions, and why each one was chosen: [`docs/mobile/native-integrations.md`](../docs/mobile/native-integrations.md).

### Expo Go is not sufficient

[V] `react-native-webrtc` and the planned frame-capture module contain native code that is not part of the Expo Go app. [P] The app is developed and tested with **Expo development builds** (`expo-dev-client`, built with EAS) on physical iOS and Android devices. Simulators and emulators cannot verify camera, WebRTC or audio behaviour.

## Project Structure

Current directories (empty apart from `.gitkeep` files) and what each will hold:

```text
mobile/
  README.md                this file
  app/                     [P] expo-router screens
    (auth)/                sign-in, verification-state screens
    (supplier)/            listings, orders, sessions, live workspace
    (reseller)/            browse, listing detail, live watch, checkout, orders
  src/
    api/                   [P] typed client for /api/mobile/* (Bearer token, refresh-once retry)
    live/                  [P] WHIP publisher, WHEP player, broadcast state and heartbeat
    grading/               [P] three-shot capture flow over the frame-capture module
  modules/
    frame-capture/         [P] local Expo native module (Swift / Kotlin)
  assets/                  [P] icons, splash
```

Two planned files are deliberately **not** created yet, because an empty or placeholder version would be misleading:

- `mobile/src/supabase.ts`: the mobile Supabase client with persistent session storage.
- `mobile/src/shared.ts`: the allowlisted barrel through which mobile imports platform-independent modules from the root `src/` (see [architecture.md § Shared code boundary](../docs/mobile/architecture.md#c-shared-code-boundary)).

There is no `package.json` yet either. Dependencies are pinned and installed at the M0 dependency-validation stage (see below), not before.

## Dependency and Configuration Isolation

[P] `mobile/` will have its own `package.json`, lockfile, `tsconfig.json`, ESLint, test and build configuration. **No npm workspaces.**

- **Why no workspaces.** [V] The web app runs Next 16 with `react@^19.2.8`. [P] Expo SDK 56 pins `react@19.2.3` and `react-native@0.85.3`. Separate installs avoid hoisting and duplicate-React conflicts, and keep the Next.js build and Netlify deploy independent of native tooling.
- **Root configuration exclusions.** [V] The root `tsconfig.json` includes `**/*.ts`, and `eslint.config.mjs` and `vitest.config.ts` scan the whole repository. [P] They must exclude `mobile/**` **before the first `.ts` file is added here**. Today `mobile/` contains no TypeScript, so nothing needs excluding yet.
- **Importing shared code.** [P] Mobile imports from `src/` only through `mobile/src/shared.ts`, and lint rules enforce it. Metro resolves `zod`, `libphonenumber-js` and `@supabase/*` from `mobile/node_modules` (EAS installs only `mobile/`).

## Prerequisites (for when implementation starts)

- Node.js 22 (matches the web CI in `.github/workflows/ci.yml`) [V].
- An Expo account with EAS Build, an Apple Developer account and a Google Play developer account [P].
- At least one physical iPhone and one physical Android device [P].
- Access to the same Supabase project and to the web app's `/api/*` deployment (Netlify) [P]. Mobile holds only public keys: the Supabase URL and anon key, and the Stripe publishable key. Never the service-role key or any server secret.

**Setup commands are intentionally not listed.** The project is not initialised. M0 defines and validates the exact install and build steps, and this README will be updated with them then.

## Milestones (summary)

[P] The detailed roadmap lives in the approved mobile technical plan. The repository holds only this summary.

| Milestone | Outcome |
|---|---|
| M0 | Pinned native dependencies validated with an EAS development build on real devices. Gates all native work. |
| M1 | Backend: Bearer helper, shared core functions, the 14 `/api/mobile/*` routes, tests, web regression. Server-side only. |
| M2 | Livestream proof of concept (WHIP/WHEP on devices, recovery). Go/no-go. |
| M3 | AI-grading proof of concept (non-disruptive frame capture). Go/no-go; grading is deferred if it fails. |
| M4 | Expo foundation: auth, navigation, verification states, shared code, API client. |
| M5 / M6 | Full supplier / reseller experience. |
| M7 / M8 | Cross-platform hardening, then release. |

## Documentation

| Document | Covers |
|---|---|
| [`docs/mobile/m1-summary.md`](../docs/mobile/m1-summary.md) | **Start here:** what M1 built, where it lives, and why |
| [`docs/mobile/architecture.md`](../docs/mobile/architecture.md) | Principles, reuse boundaries, shared-code boundary, backend and auth architecture, repository isolation |
| [`docs/mobile/api-contract.md`](../docs/mobile/api-contract.md) | The 14 planned `/api/mobile/*` endpoints and the direct-Supabase operations |
| [`docs/mobile/native-integrations.md`](../docs/mobile/native-integrations.md) | Pinned versions, WHIP/WHEP livestreaming, grading frame capture, PaymentSheet, the M0 gate |
| [`docs/mobile/scope.md`](../docs/mobile/scope.md) | V1 scope, exclusions, accepted limitations, external release dependencies |
| [`docs/mobile/testing.md`](../docs/mobile/testing.md) | Test layers and acceptance criteria |

The existing domain docs (`docs/*.md`) and `claude.md` still apply in full: mobile changes no business rule.
