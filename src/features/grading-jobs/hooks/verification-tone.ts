import type { VerificationResult } from '../types'

// Single mapping of VerificationResult to a tone for both the supplier
// panel and the viewer overlay. Failed is a job status, handled by each
// caller.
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
