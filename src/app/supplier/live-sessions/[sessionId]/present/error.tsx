'use client'

import { SupplierLiveWorkspaceErrorState } from '@/features/live-sessions/components/supplier-live-workspace-error-state'

// Next.js's own error.tsx route-segment boundary convention, same
// pattern as live/[sessionId]/watch/error.tsx. Must be a Client
// Component per Next.js's own requirement.
export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <SupplierLiveWorkspaceErrorState onRetry={reset} />
}
