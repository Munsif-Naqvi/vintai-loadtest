import { AppShell } from "@/components/layout/app-shell"

// (marketplace) is a Next.js route group — invisible in the URL, so
// this does not change / or /listings/[id]'s actual paths at all. It
// exists solely to apply the shared AppShell (Stage 1B) to exactly
// these two public pages, without affecting any other top-level route
// (/live, /checkout, /sign-in, etc. all remain outside this group,
// completely unaffected).
//
// AppShell already supports a signed-out state (its own comment from
// Stage 1B notes this was built anticipating exactly this moment) —
// these are the first public, unauthenticated-accessible pages to
// actually exercise that branch.
export default function MarketplaceLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>
}