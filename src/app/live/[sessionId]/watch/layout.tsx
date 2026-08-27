import { AppShell } from "@/components/layout/app-shell"

// Wraps the Live Viewer with the shared app shell/nav (Stage 9), same
// as the (discovery) route group did for /live itself in Stage 8 — the
// approved wireframe shows the same nav bar across the discovery and
// watch screens. Scoped to exactly this route (via being a layout at
// this exact segment) — it does not affect /live or any other route.
export default function WatchLiveSessionLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
