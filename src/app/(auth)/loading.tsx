import { AuthPageSkeleton } from '@/features/auth/components/auth-page-skeleton'

// Next.js's own loading.tsx route-segment convention — shown while this
// route segment's payload streams in. Mirrors the real sign-in page's
// own outer container exactly (see that file), so the transition from
// skeleton to real content doesn't shift layout.
export default function Loading() {
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-4 py-12">
      <AuthPageSkeleton />
    </div>
  )
}
