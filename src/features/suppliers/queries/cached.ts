import { cachePublic, PUBLIC_TAGS, publicSupabase } from '@/lib/cache/public-cache'
import type { SupplierDirectoryState } from '../validation/supplier-directory'
import { getSupplierDirectory, type SupplierDirectoryView } from './get-supplier-directory'
import { getPublicSupplierById } from './search-suppliers'

// Cached, sign-in-free versions of the public supplier queries used by the
// directory and supplier pages (see lib/cache/public-cache.ts). Refreshed
// instantly by PUBLIC_TAGS.suppliers (profile edits); the directory also
// shows live status, so PUBLIC_TAGS.live refreshes it too.

export function getCachedSupplierDirectory(state: SupplierDirectoryState) {
  return cachePublic(
    'supplier-directory',
    [state],
    [PUBLIC_TAGS.suppliers, PUBLIC_TAGS.live, PUBLIC_TAGS.listings],
    () => getSupplierDirectory(publicSupabase(), state),
    // Suppliers without their live status is a partial failure: not shared.
    (v: SupplierDirectoryView) => v.kind === 'ok' && v.sessionsAvailable
  )
}

export function getCachedPublicSupplierById(supplierId: string) {
  return cachePublic('public-supplier', [supplierId], [PUBLIC_TAGS.suppliers], () =>
    getPublicSupplierById(publicSupabase(), supplierId)
  )
}
