'use client'

import { SupplierLiveWorkspaceErrorState } from '@/features/live-sessions/components/supplier-live-workspace-error-state'

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <SupplierLiveWorkspaceErrorState onRetry={reset} />
}
