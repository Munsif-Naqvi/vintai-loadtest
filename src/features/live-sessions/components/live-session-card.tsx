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
export function LiveSessionCard({ sessionId, title, availability, presenting }: LiveSessionCardProps) {
  return (
    <Link
      href={`/live/${sessionId}/watch`}
      className="group focus-visible:ring-ring block overflow-hidden rounded-xl outline-none focus-visible:ring-3"
    >
      <Card className="gap-0 overflow-hidden py-0 transition-colors group-hover:border-foreground/30">
        <div className="bg-sidebar relative flex aspect-video items-center justify-center overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
          {availability === "live" ? (
            <div className="absolute top-2.5 left-2.5 flex items-center gap-1 rounded-full bg-destructive px-2.5 py-0.5 text-[11px] font-bold text-white">
              <span className="size-1.5 animate-pulse rounded-full bg-white" />
              LIVE
            </div>
          ) : (
            <div className="bg-brand-amber text-brand-amber-foreground absolute top-2.5 left-2.5 flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold">
              {availability === "starting_soon" ? "Starting soon" : "Reconnecting…"}
            </div>
          )}
          <div className="absolute top-2.5 right-2.5">
            <LiveViewerCountBadge liveSessionId={sessionId} />
          </div>
        </div>

        <div className="flex flex-col gap-1 p-3.5">
          <p className="truncate text-sm font-semibold">{title}</p>
          <p className="text-muted-foreground truncate text-xs">
            {presenting
              ? `Now presenting: ${presenting.title} · ${formatPrice(presenting.price)}`
              : "Nothing presenting yet"}
          </p>
        </div>
      </Card>
    </Link>
  )
}
