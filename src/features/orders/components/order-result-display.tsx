import { Card, CardContent } from "@/components/ui/card"

interface OrderResultDisplayProps {
  status: "Paid" | "Payment Failed"
}

function SuccessIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12l5 5L18 6" />
    </svg>
  )
}

function FailureIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 3l9 16H2L11 3z" />
      <path d="M11 9v4" />
      <path d="M11 16.5h.01" />
    </svg>
  )
}

// Exact wording specified for this milestone. The backend/webhook is
// authoritative — this component only ever renders a status already
// confirmed by the database, never something inferred client-side.
//
// Restyled for Stage 4 (checkout UI migration) to use the shared
// Card primitive and the success/destructive design tokens (matching
// OrderStatusPill's established tone mapping) instead of a hardcoded
// emerald-600. The status prop and both exact copy strings are
// unchanged — presentation only.
//
// Note: 'Payment Failed' covers both a genuine card decline AND losing
// the inventory race to a faster buyer (see payments.md) — the order
// row itself carries no field distinguishing the two reasons, so this
// component cannot show a more specific message for the inventory case
// without fabricating data that doesn't exist.
export function OrderResultDisplay({ status }: OrderResultDisplayProps) {
  const isPaid = status === "Paid"

  return (
    <Card className="py-6">
      <CardContent className="flex flex-col items-center gap-3 text-center">
        <div
          className={
            isPaid
              ? "bg-success-muted text-success flex size-12 items-center justify-center rounded-2xl"
              : "bg-destructive-muted text-destructive flex size-12 items-center justify-center rounded-2xl"
          }
        >
          {isPaid ? <SuccessIcon /> : <FailureIcon />}
        </div>
        <p
          className={
            isPaid
              ? "text-success text-base font-semibold"
              : "text-destructive text-base font-semibold"
          }
        >
          {isPaid ? "Order confirmed" : "Payment could not be completed"}
        </p>
      </CardContent>
    </Card>
  )
}
