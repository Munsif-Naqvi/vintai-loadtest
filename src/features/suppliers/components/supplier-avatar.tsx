import { cn } from "@/utils/utils"

// The supplier's public name, or a neutral label. Never derived from
// anything else (no email-based fallback).
export function supplierDisplayName(displayName: string | null): string {
  return displayName ?? "Unnamed supplier"
}

function initials(displayName: string | null): string {
  if (!displayName) return "?"
  const parts = displayName.trim().split(/\s+/)
  const letters = parts.length >= 2 ? parts[0][0] + parts[1][0] : Array.from(displayName.trim()).slice(0, 2).join("")
  return letters.toUpperCase()
}

interface SupplierAvatarProps {
  displayName: string | null
  // Already vetted by publicAvatarUrl(); null shows initials.
  avatarUrl: string | null
  size?: "default" | "large"
  className?: string
}

// Decorative: the supplier's name is always shown next to it.
export function SupplierAvatar({ displayName, avatarUrl, size = "default", className }: SupplierAvatarProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "bg-sidebar-primary text-sidebar-primary-foreground flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold",
        size === "large" ? "size-16 text-lg" : "size-11 text-sm",
        className
      )}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        initials(displayName)
      )}
    </div>
  )
}
