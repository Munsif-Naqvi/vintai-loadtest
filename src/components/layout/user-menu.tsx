"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { logout } from "@/features/auth/actions/log-out"
import { cn } from "@/utils/utils"

interface UserMenuProps {
  displayName: string | null
  roleLabel: string
}

// Reuses the existing logout() Server Action directly — the same
// underlying sign-out logic LogoutButton already uses, just without
// LogoutButton's own styling (a full standalone button), which doesn't
// fit a dropdown menu item's visual context. No sign-out logic is
// duplicated here; this only calls the existing action.
function SignOutMenuItem() {
  async function handleSignOut(): Promise<void> {
    await logout()
  }

  return (
    <form action={handleSignOut}>
      <button
        type="submit"
        className="text-destructive hover:bg-destructive-muted flex w-full items-center gap-2 border-t border-border px-3.5 py-2.5 text-left text-sm font-medium"
      >
        Sign out
      </button>
    </form>
  )
}

function getInitials(name: string | null, fallback: string): string {
  if (!name) return fallback.slice(0, 2).toUpperCase()
  const parts = name.trim().split(/\s+/)
  const initials = parts.length >= 2 ? parts[0][0] + parts[1][0] : name.slice(0, 2)
  return initials.toUpperCase()
}

// A small, isolated Client Component — the smallest piece of the shell
// that genuinely needs interactive state (open/closed) and outside-
// click/Escape-to-close behavior. The rest of the shell around it stays
// a Server Component.
export function UserMenu({ displayName, roleLabel }: UserMenuProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [])

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${displayName ?? roleLabel}`}
        className="bg-sidebar-primary text-sidebar-primary-foreground flex size-8 items-center justify-center rounded-md text-xs font-bold"
      >
        {getInitials(displayName, roleLabel)}
      </button>

      {open && (
        <div
          role="menu"
          className={cn(
            "bg-popover text-popover-foreground absolute top-10 right-0 z-50 w-48 overflow-hidden rounded-lg border border-border shadow-lg"
          )}
        >
          <div className="border-b border-border px-3.5 py-3">
            <p className="text-muted-foreground text-xs">Signed in as</p>
            <p className="truncate text-sm font-semibold">{displayName ?? roleLabel}</p>
          </div>
          <Link
            href="/settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="hover:bg-muted flex items-center gap-2 px-3.5 py-2.5 text-sm font-medium"
          >
            Account
          </Link>
          <SignOutMenuItem />
        </div>
      )}
    </div>
  )
}