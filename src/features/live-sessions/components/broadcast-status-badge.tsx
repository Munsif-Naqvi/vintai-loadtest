import { Badge } from "@/components/ui/badge"
import type { BroadcastState } from "./browser-broadcaster"

// Broadcast status, separate from session status: a Live session isn't
// on air until Start Broadcasting. Pulsing red only for 'live'.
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
