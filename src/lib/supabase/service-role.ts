import { createClient } from '@supabase/supabase-js'

// Bypasses RLS. Server-only (Server Actions / Route Handlers); never
// import from client code. Callers must do their own authorization
// checks first.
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