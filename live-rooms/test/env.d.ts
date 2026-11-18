// Types the `env` from "cloudflare:test" as this Worker's Env.
type LiveRoomsEnv = import('../src/env').Env

declare namespace Cloudflare {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- merges this Worker's Env into Cloudflare.Env
  interface Env extends LiveRoomsEnv {}
}
