import { AuthPageSkeleton } from '@/features/auth/components/auth-page-skeleton'

// Matches the sign-in page's container so nothing shifts.
export default function Loading() {
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-4 py-12">
      <AuthPageSkeleton />
    </div>
  )
}
