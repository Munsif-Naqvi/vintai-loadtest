import { AppShell } from "@/components/layout/app-shell"

// Refinement 9 (2026-08-28): moved up from listings/[id]/layout.tsx to
// this segment level so it also wraps the new /listings index page
// (the full catalogue — see that page's own comment) without a second,
// duplicate copy of this exact file. Next.js layouts cascade to child
// segments, so /listings/[id] is still wrapped in AppShell exactly as
// before — nothing about its own behavior changes, this only removes
// the now-redundant copy that used to live at that level.
export default function ListingsLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
