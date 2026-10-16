import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import type { LiveSession } from "../types"

interface LiveNowCardProps {
  session: LiveSession | null
  presentingListingTitle: string | null
  viewerCount: number | null
}

const whiteButton = buttonVariants({
  className: "w-fit bg-white text-foreground hover:bg-white/90",
})

// Presentational only; data comes from app/supplier/page.tsx. When
// nothing is live it shows a "Go live" entry point instead.
export function LiveNowCard({ session, presentingListingTitle, viewerCount }: LiveNowCardProps) {
  if (!session) {
    return (
      <div className="bg-primary text-primary-foreground flex flex-col justify-between gap-4 rounded-2xl p-5 content:flex-row content:items-end content:p-6">
        <div className="flex flex-col gap-1.5">
          <p className="text-primary-foreground/70 text-xs font-bold tracking-wider uppercase">Live now</p>
          <p className="font-heading text-xl font-bold">You&apos;re not live right now.</p>
        </div>
        <Link href="/supplier/live-sessions" className={whiteButton}>
          Go live
        </Link>
      </div>
    )
  }

  return (
    <div className="bg-primary text-primary-foreground flex flex-col justify-between gap-4 rounded-2xl p-5 content:flex-row content:items-end content:p-6">
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="flex items-center gap-2 text-xs font-bold tracking-wider text-[#FCA5A0] uppercase">
          <span className="bg-live motion-safe:animate-pulse size-2 rounded-full" aria-hidden="true" />
          Live now
        </p>
        <p className="font-heading truncate text-2xl font-bold">{session.title}</p>
        <p className="text-primary-foreground/75 text-sm">
          {presentingListingTitle ? `Presenting: ${presentingListingTitle}` : "Nothing presenting yet"}
          {viewerCount !== null && ` · ${viewerCount} watching`}
        </p>
      </div>
      <Link href={`/supplier/live-sessions/${session.id}/present`} className={whiteButton}>
        Resume live workspace
      </Link>
    </div>
  )
}
