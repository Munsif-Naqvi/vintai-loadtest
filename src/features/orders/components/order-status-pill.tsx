import { StatusPill } from "@/components/ui/status-pill"
import type { OrderStatus } from "../types"

// This is exactly the boundary Stage 1A/1B established: StatusPill
// itself has no idea what "Paid" or "Shipped" means — this file is
// where that domain knowledge lives, mapping the real OrderStatus enum
// onto StatusPill's generic tones. Colors verified against the
// approved wireframe's own CSS (vintai-shared.css), not guessed:
// Pending=neutral, Paid=info(blue), Shipped=warning(amber),
// Completed=success(green), Payment Failed=destructive(red).
const STATUS_TONE: Record<OrderStatus, "neutral" | "info" | "warning" | "success" | "destructive"> = {
  Pending: "neutral",
  Paid: "info",
  Shipped: "warning",
  Completed: "success",
  "Payment Failed": "destructive",
}

// User-facing label — "Pending" (the stored OrderStatus value) reads as
// "Pending Payment" per this refinement's terminology requirement. Only
// the displayed text changes; the underlying OrderStatus value driving
// STATUS_TONE and every transition/authorization check is untouched.
const STATUS_LABEL: Record<OrderStatus, string> = {
  Pending: "Pending Payment",
  Paid: "Paid",
  Shipped: "Shipped",
  Completed: "Completed",
  "Payment Failed": "Payment Failed",
}

interface OrderStatusPillProps {
  status: OrderStatus
  label?: string
  className?: string
}

export function OrderStatusPill({ status, label, className }: OrderStatusPillProps) {
  return (
    <StatusPill tone={STATUS_TONE[status]} className={className}>
      {label ?? STATUS_LABEL[status]}
    </StatusPill>
  )
}