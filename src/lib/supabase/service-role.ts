import { createClient } from '@supabase/supabase-js'

// Bypasses RLS entirely — this is the service_role key, not the anon key.
// Must NEVER be imported into a Client Component or otherwise reach the
// browser bundle; only ever call this from Server Actions / Route
// Handlers, for the specific operations RLS was intentionally left
// without a client-facing policy for (e.g. grading-job-media Storage
// uploads — see capture-grading-job-media.ts). Every caller of this
// client is responsible for having already performed its own explicit
// authorization checks before using it; this client does not check
// anything itself.
export function createServiceRoleClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  )
}