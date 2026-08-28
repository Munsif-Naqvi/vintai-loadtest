import type { VerificationResult } from '../types'

// Same boundary OrderStatusPill/ListingStatusBadge establish for their
// own domains: the actual tone tokens (success/destructive/warning) are
// generic, but which VerificationResult maps to which is a real domain
// decision that belongs here, once, rather than re-derived independently
// in LiveGradingPanel (supplier panel) and LiveGradingResultViewer
// (reseller viewer overlay) as it previously was. This intentionally
// covers only VerificationResult — a grading job's Failed status is a
// separate concept (GradingJobStatus, not VerificationResult) and each
// caller already renders it via its own distinct, context-appropriate
// branch; this helper doesn't take a position on it.
export type VerificationTone = 'success' | 'destructive' | 'warning'

export function getVerificationTone(result: VerificationResult): VerificationTone {
  switch (result) {
    case 'Match':
      return 'success'
    case 'Mismatch':
      return 'destructive'
    case 'Uncertain':
      return 'warning'
  }
}
