import type { Profile } from '../types'

// Pure business routing rule: given a Profile, return where that user
// should land after authenticating. No I/O, no redirects, no side effects.
export function getPostAuthRoute(profile: Profile): string {
  if (profile.role === 'reseller') {
    return '/reseller'
  }

  switch (profile.supplier_verification_status) {
    case 'Verified':
      return '/supplier'
    case 'Rejected':
      return '/supplier/rejected'
    case 'Pending':
      return '/supplier/pending'
    case 'NotApplied':
      // NotApplied is only meaningful for Resellers; a Supplier is always
      // assigned Pending at creation. Supplier + NotApplied is therefore
      // an impossible state under the current architecture — fail loudly
      // rather than silently routing it somewhere.
      throw new Error(
        `Impossible state: Supplier with supplier_verification_status = NotApplied (profile id: ${profile.id})`
      )
  }
}