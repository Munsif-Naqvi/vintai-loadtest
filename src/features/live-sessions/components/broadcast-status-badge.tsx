import { Badge } from "@/components/ui/badge"
import type { BroadcastState } from "./browser-broadcaster"

// Broadcast status, kept separate from session status (2026-10-11): a
// Live session only means the session is open — the supplier still has
// to select Start Broadcasting before viewers see anything. This reads
// BrowserBroadcaster's own BroadcastState as-is; it never infers a
// broadcast from session status. Pulsing red is reserved for an actual
// broadcast ('live').
const LABELS: Record<BroadcastState, string> = {
  idle: "Not broadcasting",
  requesting_camera: "Not broadcasting",
  camera_unavailable: "Not broadcasting",
  permission_denied: "Not broadcasting",
  ready: "Not broadcasting",
  connecting: "Connecting…",
  live: "Broadcasting",
  connection_lost: "Connection lost",
  ending: "Ending…",
  ended: "Broadcast ended",
}

const TONES: Record<BroadcastState, "neutral" | "info" | "warning"> = {
  idle: "neutral",
  requesting_camera: "neutral",
  camera_unavailable: "neutral",
  permission_denied: "neutral",
  ready: "neutral",
  connecting: "info",
  live: "neutral",
  connection_lost: "warning",
  ending: "neutral",
  ended: "neutral",
}

export function BroadcastStatusBadge({ state }: { state: BroadcastState }) {
  if (state === "live") {
    return (
      <Badge className="bg-destructive gap-1 border-none text-white">
        <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-white" />
        Broadcasting
      </Badge>
    )
  }

  return <Badge tone={TONES[state]}>{LABELS[state]}</Badge>
}
