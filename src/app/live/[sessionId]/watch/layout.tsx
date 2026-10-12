import { AppShell } from "@/components/layout/app-shell"

// Wraps the watch page in AppShell.
export default function WatchLiveSessionLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
