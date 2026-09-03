import Link from "next/link"
import { getCurrentUserProfile } from "@/features/auth/server/get-current-user-profile"
import { NavLinks, type NavItem } from "./nav-links"
import { UserMenu } from "./user-menu"
import { Footer } from "./footer"

// Shared application shell — presentation infrastructure only. It may
// know the authenticated user's role and display name (consumed via
// the existing getCurrentUserProfile(), not re-implemented here) and
// the current route (via NavLinks' own usePathname()). It has no
// knowledge of listings, orders, GMV, grading, live-session
// presentation state, or any other domain concept — those remain
// entirely out of scope for this component, per this stage's explicit
// boundary requirement.
//
// Static, fixed nav item arrays — not fetched from anywhere, not
// derived from any feature's data. These are shell infrastructure,
// matching the wireframe's own nav structure and using only routes
// that genuinely exist in the app today; no destination was invented.
const SUPPLIER_NAV_ITEMS: NavItem[] = [
  { href: "/supplier", label: "Dashboard" },
  { href: "/supplier/listings", label: "Listings" },
  { href: "/supplier/live-sessions", label: "Live Sessions" },
  { href: "/supplier/orders", label: "Orders" },
  { href: "/policies", label: "Policies" },
]

// Refinement 9 (2026-08-28): "Listings" now points at /listings (the
// full catalogue), not / — / is the homepage/discovery landing page
// (a small preview of each), while /listings remains the actual full
// listings discovery surface, matching what clicking "Listings" here
// has always meant to a reseller. The logo link (below) still goes to /
// for either role, which is exactly the homepage/landing concept this
// refinement introduces — no change needed there.
//
// Refinement 11: added Dashboard (-> /reseller, the existing reseller
// dashboard route — same page SUPPLIER_NAV_ITEMS' own "Dashboard" entry
// points at for the supplier side, just the reseller equivalent).
// Resellers previously had no way back to their own dashboard from the
// nav at all; this brings them to parity with suppliers, who already
// had one. No new route — /reseller already existed and was already
// reachable directly by URL, just not linked from here.
const RESELLER_NAV_ITEMS: NavItem[] = [
  { href: "/reseller", label: "Dashboard" },
  { href: "/live", label: "Live" },
  { href: "/listings", label: "Listings" },
  { href: "/reseller/orders", label: "My Orders" },
  { href: "/policies", label: "Policies" },
]

// Signed-out visitors — every route through AppShell (the landing page,
// /listings, /live, checkout, etc.) now gets this instead of an empty
// nav row. "How it works" is the one in-page anchor (the section only
// exists on the landing page itself, at #how) — from elsewhere it
// navigates home and jumps to it, same as any other /#hash link. "Apply
// as Supplier" deliberately reuses the existing /sign-up route (the same
// destination as the landing page's own supplier-band CTA) rather than
// inventing a dedicated application flow — sign-up is where role is
// actually chosen; this is an acquisition label on that same entry
// point, not a second identity or a "sign in as supplier" mechanism.
const PUBLIC_NAV_ITEMS: NavItem[] = [
  { href: "/live", label: "Live" },
  { href: "/listings", label: "Listings" },
  { href: "/#how", label: "How it works" },
  { href: "/sign-up", label: "Apply as Supplier" },
  { href: "/policies", label: "Policies" },
]

interface AppShellProps {
  children: React.ReactNode
  // Opt-in, off by default — every existing AppShell consumer keeps
  // exactly its current constrained/padded `<main>` unless it explicitly
  // asks otherwise. When true, `<main>` renders with no max-width or
  // padding of its own, so a full-bleed section (the landing page's
  // hero) can be a direct, unconstrained child of it. The caller is
  // then responsible for re-applying the normal `mx-auto max-w-6xl
  // px-4 ... content:px-6 ...` constraint around its own non-full-bleed
  // content — see (marketplace)/page.tsx, the only current user of this.
  fullBleedMain?: boolean
}

// Resolves the authenticated profile itself, via the same canonical
// getCurrentUserProfile() call used everywhere else in this codebase —
// this is "consuming existing role information," not "implementing
// role determination." The wrapping layout files that render this
// component do not need to pass a role prop at all: by the time either
// layout ever renders, the existing Proxy + authorizeRoute() have
// already guaranteed a supplier is the only kind of profile that can
// reach a /supplier/* route, and a reseller the only kind that can
// reach /reseller/* — so profile.role is already correctly paired with
// which route tree is actually rendering, by construction. This
// component adds no new authorization decision of its own; navigation
// visibility here is presentation only, never a security boundary.
export async function AppShell({ children, fullBleedMain = false }: AppShellProps) {
  const profile = await getCurrentUserProfile()

  const navItems = !profile
    ? PUBLIC_NAV_ITEMS
    : profile.role === "supplier"
      ? SUPPLIER_NAV_ITEMS
      : RESELLER_NAV_ITEMS

  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-sidebar sticky top-0 z-40">
        {/* h-12/content:h-13 (48px/52px) is a fixed height at every
            breakpoint, not padding-derived — the landing page's hero
            needs a reliable, hardcodable header height to size its own
            `min-height` against (`min-h-[calc(100svh-48px)]
            content:min-h-[calc(100svh-52px)]`), and a padding-derived
            height would drift with font metrics/line-height instead of
            being a number anything else can depend on. */}
        <div className="mx-auto flex h-12 max-w-6xl flex-nowrap items-center gap-x-3 px-4 content:h-13 content:gap-x-5 content:px-6">
          {/* Refinement 11: the logo is the application's global home
              link for every role, including a signed-in supplier — it
              previously went to /supplier instead of /, which meant a
              supplier had no logo-click path back to the public
              homepage at all. Reaching /supplier is still one click
              away via the "Dashboard" nav item right next to it (see
              SUPPLIER_NAV_ITEMS above), so nothing supplier-specific
              becomes harder to reach — this only changes what the logo
              itself does. */}
          <Link
            href="/"
            className="text-sidebar-foreground shrink-0 text-lg font-extrabold tracking-tight"
          >
            Vint<span className="text-brand-amber">AI</span>
          </Link>

          {/* Previously gated on `profile` — signed-out visitors saw no
              nav links at all. Now always shown: PUBLIC_NAV_ITEMS gives
              signed-out visitors the same row, just with public
              destinations instead of role-specific ones. */}
          <div className="bg-sidebar-border hidden h-4.5 w-px shrink-0 content:block" />
          <NavLinks items={navItems} />

          <div className="flex-1" />

          {profile ? (
            <div className="flex items-center gap-3.5">
              {/* Static role indicator, not an interactive switch — see
                  this stage's report: VintAI accounts are permanently
                  one role or the other, so a toggle between "viewing as
                  supplier/reseller" would imply a capability that does
                  not exist in the actual domain. */}
              <span className="bg-sidebar-accent text-sidebar-foreground/80 rounded-full px-2.5 py-1 text-xs font-semibold capitalize">
                {profile.role}
              </span>
              <UserMenu displayName={profile.display_name} roleLabel={profile.role} />
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/sign-in"
                className="text-sidebar-foreground/70 hover:text-sidebar-foreground rounded-md px-3 py-1.5 text-sm font-semibold"
              >
                Sign in
              </Link>
              <Link
                href="/sign-up"
                className="bg-brand-amber text-brand-amber-foreground rounded-md px-3.5 py-1.5 text-sm font-bold"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      </header>

      {/* The shell provides a consistent content region only — it does
          not know or care what a specific page renders inside it
          (a listing grid, an order table, a dashboard metric grid,
          etc.). That remains entirely a page/feature concern. Uses
          Tailwind's own max-w-6xl (72rem/1152px) as a close, standard-
          scale match to the wireframe's literal 1200px container width
          — deliberately NOT the --breakpoint-content token, which is a
          responsive breakpoint, not a container width; conflating the
          two would have been a real bug, not a stylistic choice. */}
      <main
        className={
          fullBleedMain
            ? "flex-1"
            : "mx-auto w-full max-w-6xl flex-1 px-4 py-6 content:px-6 content:py-7"
        }
      >
        {children}
      </main>

      <Footer />
    </div>
  )
}