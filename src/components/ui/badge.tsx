import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/utils/utils"

// Deliberately generic tone names (neutral/success/warning/info/
// destructive/outline) — never "draft," "published," "verified,"
// "paid," etc. Per Stage 1A's explicit boundary requirement, this
// component has no idea what a listing, order, or supplier is; a
// feature component (e.g. a future ListingStatusBadge) is responsible
// for mapping its own domain state onto one of these tones.
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3 [&_svg]:pointer-events-none",
  {
    variants: {
      tone: {
        neutral: "bg-muted text-muted-foreground border border-border",
        success: "bg-success-muted text-success",
        warning: "bg-warning-muted text-warning",
        info: "bg-info-muted text-info",
        destructive: "bg-destructive-muted text-destructive",
        outline: "border border-border text-foreground",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  }
)

function Badge({
  className,
  tone,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ tone, className }))} {...props} />
  )
}

export { Badge, badgeVariants }