import { StatusPill } from "@/components/ui/status-pill"
import type { OrderStatus } from "../types"

// Order status -> StatusPill tone, per the wireframe: Pending=neutral,
// Paid=info, Shipped=warning, Completed=success, Payment Failed=destructive.
const STATUS_TONE: Record<OrderStatus, "neutral" | "info" | "warning" | "success" | "destructive"> = {
  Pending: "neutral",
  Paid: "info",
  Shipped: "warning",
  Completed: "success",
  "Payment Failed": "destructive",
}

// Display labels only; "Pending" shows as "Pending Payment".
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