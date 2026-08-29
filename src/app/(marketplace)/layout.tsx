import { AppShell } from "@/components/layout/app-shell"
import { getCurrentUserProfile } from "@/features/auth/server/get-current-user-profile"

// (marketplace) is a Next.js route group — invisible in the URL, so
// this does not change /'s actual path at all. It exists solely to
// apply the shared AppShell to this one public page, without affecting
// any other top-level route (/listings, /live, /checkout, /sign-in,
// etc. all remain outside this group, completely unaffected).
//
// fullBleedMain: the landing page's hero needs to be a genuinely
// unconstrained child of <main> to render truly full-bleed (see
// hero-section.tsx's own comment on why CSS/JS tricks that fight a
// fixed-width ancestor from the outside are fragile) — only signed-out
// visitors ever see that hero (page.tsx renders it conditionally), so
// this only asks AppShell to drop <main>'s own constraint when there's
// no profile. Every other AppShell consumer is untouched: this prop
// defaults to false and this is the only call site that passes it.
export default async function MarketplaceLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentUserProfile()

  return <AppShell fullBleedMain={!profile}>{children}</AppShell>
}