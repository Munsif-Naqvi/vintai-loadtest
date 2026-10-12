import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import type { LiveSession } from "../types"

interface LiveNowCardProps {
  session: LiveSession | null
  presentingListingTitle: string | null
  viewerCount: number | null
}

// Presentational only; data comes from app/supplier/page.tsx. When
// nothing is live it shows a "Go live" entry point instead.
export function LiveNowCard({ session, presentingListingTitle, viewerCount }: LiveNowCardProps) {
  if (!session) {
    return (
      <div className="bg-sidebar text-sidebar-foreground flex flex-col justify-between gap-3 rounded-xl p-5">
        <div>
          <p className="text-sidebar-foreground/50 mb-2 text-xs font-bold tracking-wide uppercase">
            Live now
          </p>
          <p className="text-sidebar-foreground/70 text-sm">No live session right now.</p>
        </div>
        <Link
          href="/supplier/live-sessions"
          className={buttonVariants({ variant: "amber", className: "w-fit" })}
        >
          Go live
        </Link>
      </div>
    )
  }

  return (
    <div className="bg-sidebar text-sidebar-foreground flex flex-col justify-between gap-3 rounded-xl p-5">
      <div>
        <p className="text-sidebar-foreground/50 mb-2 text-xs font-bold tracking-wide uppercase">
          Live now
        </p>
        <p className="text-base font-extrabold">{session.title}</p>
        <p className="text-sidebar-foreground/50 mt-1 text-xs">
          {presentingListingTitle ? `Presenting: ${presentingListingTitle}` : "Nothing presenting yet"}
          {viewerCount !== null && ` · ${viewerCount} watching`}
        </p>
      </div>
      <Link
        href={`/supplier/live-sessions/${session.id}/present`}
        className={buttonVariants({ variant: "amber", className: "w-fit" })}
      >
        Resume live workspace
      </Link>
    </div>
  )
}
