import type { Profile } from '../types'

// Pure routing rule: where a user lands after authenticating. No I/O.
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
      // Impossible state (suppliers start as Pending): fail loudly.
      throw new Error(
        `Impossible state: Supplier with supplier_verification_status = NotApplied (profile id: ${profile.id})`
      )
  }
}