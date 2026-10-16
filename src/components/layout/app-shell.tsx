import Link from "next/link"
import { getCurrentUserProfile } from "@/features/auth/server/get-current-user-profile"
import { NavLinks, type NavItem } from "./nav-links"
import { UserMenu } from "./user-menu"
import { Footer } from "./footer"

// Shared shell: presentation only. Knows the user's role and name (via
// getCurrentUserProfile) and nothing about domain data. Nav items are
// static and only point at real routes.
const SUPPLIER_NAV_ITEMS: NavItem[] = [
  { href: "/supplier", label: "Dashboard" },
  { href: "/supplier/listings", label: "Listings" },
  { href: "/supplier/live-sessions", label: "Live Sessions" },
  { href: "/supplier/orders", label: "Orders" },
  { href: "/suppliers", label: "Suppliers" },
  { href: "/policies", label: "Policies" },
]

const RESELLER_NAV_ITEMS: NavItem[] = [
  { href: "/reseller", label: "Dashboard" },
  { href: "/live", label: "Live" },
  { href: "/listings", label: "Listings" },
  { href: "/suppliers", label: "Suppliers" },
  { href: "/reseller/orders", label: "My Orders" },
  { href: "/policies", label: "Policies" },
]

// Signed-out nav. "Apply as Supplier" goes to /sign-up, where role is chosen.
const PUBLIC_NAV_ITEMS: NavItem[] = [
  { href: "/live", label: "Live" },
  { href: "/listings", label: "Listings" },
  { href: "/suppliers", label: "Suppliers" },
  { href: "/#how", label: "How it works" },
  { href: "/sign-up", label: "Apply as Supplier" },
  { href: "/policies", label: "Policies" },
]

interface AppShellProps {
  children: React.ReactNode
  // Opt-in: <main> gets no max-width or padding, so a full-bleed section
  // (the landing hero) can sit directly in it. The caller must re-apply
  // the normal container around its other content.
  fullBleedMain?: boolean
}

// Nav visibility is presentation only, never a security boundary: the
// proxy and authorizeRoute() already ensure each route tree only renders
// for its role.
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
        {/* Fixed header height (not padding-derived): the landing hero's
            min-height subtracts exactly 48px / 52px. */}
        <div className="mx-auto flex h-12 max-w-6xl flex-nowrap items-center gap-x-3 px-4 content:h-13 content:gap-x-5 content:px-6">
          {/* The logo always links to / for every role. */}
          <Link
            href="/"
            className="text-sidebar-foreground shrink-0 text-lg font-extrabold tracking-tight"
          >
            Vint<span className="text-brand-amber">AI</span>
          </Link>

          <div className="bg-sidebar-border hidden h-4.5 w-px shrink-0 content:block" />
          <NavLinks items={navItems} />

          <div className="flex-1" />

          {profile ? (
            <div className="flex items-center gap-3.5">
              {/* Static label, not a switch: accounts have exactly one role. */}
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

      {/* max-w-6xl approximates the wireframe's 1200px container. Not the
          --breakpoint-content token: that's a breakpoint, not a width. */}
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