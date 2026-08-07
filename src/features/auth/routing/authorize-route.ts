import type { Profile } from '../types'

// Pure business authorization policy: given a Profile and a pathname,
// decide whether that route is allowed. No Supabase, no cookies, no
// NextRequest/NextResponse, no redirects, no I/O.

export type RouteAuthorizationDecision =
  | { allowed: true }
  | { allowed: false; reason: string }

function matchesPath(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`)
}

export function authorizeRoute(
  profile: Profile,
  pathname: string
): RouteAuthorizationDecision {
  if (matchesPath(pathname, '/reseller')) {
    return profile.role === 'reseller'
      ? { allowed: true }
      : { allowed: false, reason: 'This route requires the Reseller role.' }
  }

  if (matchesPath(pathname, '/supplier')) {
    if (profile.role !== 'supplier') {
      return { allowed: false, reason: 'This route requires the Supplier role.' }
    }

    // Supplier + NotApplied is an impossible business state (a Supplier is
    // always assigned Pending at creation — see getPostAuthRoute()). Fail
    // explicitly rather than treating it as Pending, Verified, or denied
    // for an ordinary business reason.
    if (profile.supplier_verification_status === 'NotApplied') {
      throw new Error(
        `Impossible state: Supplier with supplier_verification_status = NotApplied (profile id: ${profile.id})`
      )
    }

    // More specific rules evaluated before the generic /supplier/* rule.
    if (matchesPath(pathname, '/supplier/pending')) {
      return profile.supplier_verification_status === 'Pending'
        ? { allowed: true }
        : {
            allowed: false,
            reason: 'This route is only available while supplier verification is Pending.',
          }
    }

    if (matchesPath(pathname, '/supplier/rejected')) {
      return profile.supplier_verification_status === 'Rejected'
        ? { allowed: true }
        : {
            allowed: false,
            reason: 'This route is only available when supplier verification was Rejected.',
          }
    }

    // Generic /supplier/* (including /supplier itself): Verified only.
    return profile.supplier_verification_status === 'Verified'
      ? { allowed: true }
      : {
          allowed: false,
          reason: 'This route requires a Verified supplier verification status.',
        }
  }

  // Outside this policy's scope (not /reseller/* or /supplier/*) — not
  // evaluated, so not denied.
  return { allowed: true }
}