import { AppShell } from "@/components/layout/app-shell"

// Wraps /search.
export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
