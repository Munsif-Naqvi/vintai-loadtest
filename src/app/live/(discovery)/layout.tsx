import { AppShell } from "@/components/layout/app-shell"

// (discovery) is a route group — invisible in the URL, so this does not
// change /live's actual path. It exists solely to apply the shared
// AppShell to the discovery page (and its loading/error states) without
// also wrapping /live/[sessionId]/watch, which remains a sibling route
// outside this group and stays exactly as it was before this migration
// (the Live Viewer is explicitly out of scope). Same pattern already
// established by (marketplace)/layout.tsx.
export default function LiveDiscoveryLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
