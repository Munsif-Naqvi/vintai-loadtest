import { AppShell } from "@/components/layout/app-shell"

// Deliberately trivial. AppShell resolves the authenticated profile
// itself (see its own comment for why this layout doesn't need to pass
// a role prop) — this file's only job is satisfying Next.js's
// file-based routing requirement that a layout live at this exact
// segment. All real shell logic is shared with reseller/layout.tsx via
// the one AppShell component; nothing here is duplicated.
export default function SupplierLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}