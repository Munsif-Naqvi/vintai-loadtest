import Link from "next/link"
import { Card } from "@/components/ui/card"
import { formatPrice } from "@/lib/currency"
import { LiveViewerCountBadge } from "./live-viewer-count-badge"

interface PresentingInfo {
  title: string
  price: number
}

interface LiveSessionCardProps {
  sessionId: string
  title: string
  // 2026-10-12: derived from broadcast data (see broadcast-lifecycle.ts),
  // so the pulsing LIVE badge only appears while video is actually up.
  availability: "live" | "starting_soon" | "reconnecting"
  presenting: PresentingInfo | null
  // From the live rooms, up to a minute old; null or absent: not shown.
  viewerCount?: number | null
}

// Maps the wireframe's .stream-card onto real live-session data. The
// wireframe's thumbnail also shows a supplier avatar/name
// ("DenimKing Manchester") — there is no supplier business name
// anywhere in the public data layer (see ui-architecture.md's known
// data gaps), so that's deliberately omitted here rather than
// fabricated. "Now presenting" reflects the session's real active
// presentation (getActivePresentation + getPublishedListingById,
// composed in the page, not reimplemented here); a session with
// nothing currently presented says so honestly instead of guessing.
export function LiveSessionCard({ sessionId, title, availability, presenting, viewerCount = null }: LiveSessionCardProps) {
  return (
    <Link
      href={`/live/${sessionId}/watch`}
      className="group focus-visible:ring-ring/50 block overflow-hidden rounded-2xl outline-none focus-visible:ring-3"
    >
      <Card className="gap-0 overflow-hidden rounded-2xl py-0 transition-colors group-hover:border-foreground/30">
        <div className="relative flex aspect-video items-center justify-center overflow-hidden bg-[linear-gradient(160deg,var(--primary),var(--sidebar))]">
          {availability === "live" ? (
            <div className="bg-live text-live-foreground absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide">
              <span className="size-1.5 rounded-full bg-white motion-safe:animate-pulse" />
              LIVE
            </div>
          ) : (
            <div className="bg-gold text-gold-foreground absolute top-2.5 left-2.5 flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold">
              {availability === "starting_soon" ? "Starting soon" : "Reconnecting…"}
            </div>
          )}
          <div className="absolute top-2.5 right-2.5">
            <LiveViewerCountBadge count={viewerCount} />
          </div>
        </div>

        <div className="flex flex-col gap-1 p-4">
          <p className="truncate text-[15px] font-semibold">{title}</p>
          <p className="text-muted-foreground truncate text-sm">
            {presenting
              ? `Now presenting: ${presenting.title} · ${formatPrice(presenting.price)}`
              : "Nothing presenting yet"}
          </p>
        </div>
      </Card>
    </Link>
  )
}
