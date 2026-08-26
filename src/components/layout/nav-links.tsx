"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/utils/utils"

export interface NavItem {
  href: string
  label: string
}

interface NavLinksProps {
  items: NavItem[]
}

// Active-state matching handles nested routes correctly: /supplier/orders
// is active for /supplier/orders/[orderId], and /supplier/listings is
// active for /supplier/listings/[id]/edit, per this stage's explicit
// requirement. Uses a prefix match, not exact-match, with one deliberate
// exception: a bare "/" item only matches "/" exactly — otherwise every
// other route would also match it as a prefix, which is never the
// intended behavior for a home/root link.
//
// This is presentation only — usePathname() is a purely client-side
// read of the current URL, not an authorization decision of any kind.
// The route itself remains protected by the existing Proxy +
// authorizeRoute(), completely independently of what this component
// highlights. Active state is communicated with BOTH a background
// treatment AND aria-current="page" — never color alone, per this
// stage's accessibility requirement.
function isActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/"
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}

export function NavLinks({ items }: NavLinksProps) {
  const pathname = usePathname()

  return (
    <nav aria-label="Main" className="flex items-center gap-1">
      {items.map((item) => {
        const active = isActive(pathname, item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-foreground"
                : "text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground/85"
            )}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}