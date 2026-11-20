import { beforeEach } from 'vitest'
import { setSigningKeysForTests } from '@/lib/supabase/session-user'

// Tests fake supabase.auth.getClaims; they must never fetch the real
// signing keys. An empty set is "loaded" (as for a project still on a
// legacy symmetric key), so getSessionUserId goes straight to getClaims.
// session-user-keys.test.ts covers the key loading itself.
beforeEach(() => {
  setSigningKeysForTests([])
})
