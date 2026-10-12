"use client"

import { useEffect, useRef, useState } from "react"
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

// Prefix match so nested routes stay active; "/" matches only exactly.
// Presentation only, not authorization. Active state uses both styling
// and aria-current="page".
function isActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/"
  }
  return pathname === href || pathname.startsWith(`${href}/`)
}

function MenuIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <path d="M2.5 5h13M2.5 9h13M2.5 13h13" />
    </svg>
  )
}

// Below the `content` breakpoint (860px) the links collapse into a
// dropdown, using the same open/outside-click/Escape pattern as UserMenu.
export function NavLinks({ items }: NavLinksProps) {
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!mobileOpen) return

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMobileOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false)
      }
    }
    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [mobileOpen])

  return (
    <>
      {/* Desktop: row of links from the `content` breakpoint up. */}
      <nav aria-label="Main" className="hidden items-center gap-1 content:flex">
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

      {/* Mobile: one trigger; the panel is absolutely positioned so it
          doesn't push content down. */}
      <div ref={containerRef} className="relative content:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen((current) => !current)}
          aria-haspopup="true"
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav-panel"
          aria-label="Toggle navigation menu"
          className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground flex size-8 items-center justify-center rounded-md outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <MenuIcon />
        </button>

        {mobileOpen && (
          <nav
            id="mobile-nav-panel"
            aria-label="Main"
            className="bg-popover text-popover-foreground absolute top-10 left-0 z-50 flex w-48 flex-col gap-0.5 overflow-hidden rounded-lg border border-border p-1.5 shadow-lg"
          >
            {items.map((item) => {
              const active = isActive(pathname, item.href)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "rounded-md px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active
                      ? "bg-muted text-foreground"
                      : "text-foreground/80 hover:bg-muted hover:text-foreground"
                  )}
                >
                  {item.label}
                </Link>
              )
            })}
          </nav>
        )}
      </div>
    </>
  )
}
