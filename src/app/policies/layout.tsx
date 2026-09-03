import { AppShell } from "@/components/layout/app-shell"

// Public, role-agnostic page — same AppShell wrapping pattern as
// /listings, /live, etc. (see those layouts' own comments). No auth
// check here: /policies is meant to be readable signed-out, as a
// Supplier, or as a Reseller alike.
export default function PoliciesLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}
