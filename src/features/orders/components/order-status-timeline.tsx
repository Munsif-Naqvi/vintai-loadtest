import { cn } from "@/utils/utils"
import type { OrderStatus } from "../types"
import type { UserRole } from "@/features/auth/types"

interface OrderStatusTimelineProps {
  status: OrderStatus
  /** Determines which upcoming step, if any, is this viewer's action. */
  role: UserRole
  className?: string
}

// The successful lifecycle. Payment Failed is a separate terminal branch,
// rendered below.
const MAIN_STEPS: { status: Exclude<OrderStatus, "Payment Failed">; label: string }[] = [
  { status: "Pending", label: "Pending Payment" },
  { status: "Paid", label: "Paid" },
  { status: "Shipped", label: "Shipped" },
  { status: "Completed", label: "Completed" },
]

type StepState = "completed" | "actionable" | "upcoming"

// Highlights the step this viewer can act on (not the current status,
// which renders as done). Same rule as the real buttons: supplier ships
// a Paid order, reseller completes a Shipped one.
function getActionableIndex(status: OrderStatus, role: UserRole): number | null {
  if (role === "supplier" && status === "Paid") {
    return MAIN_STEPS.findIndex((step) => step.status === "Shipped")
  }
  if (role === "reseller" && status === "Shipped") {
    return MAIN_STEPS.findIndex((step) => step.status === "Completed")
  }
  return null
}

function CheckIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 6.8l2.8 2.8 5.2-5.6" />
    </svg>
  )
}

function XIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
    </svg>
  )
}

// Shared by the reseller and supplier order pages so they always agree
// on progress. Read-only: makes no status decisions.
export function OrderStatusTimeline({ status, role, className }: OrderStatusTimelineProps) {
  const currentIndex = status === "Payment Failed" ? 0 : MAIN_STEPS.findIndex((step) => step.status === status)
  const actionableIndex = getActionableIndex(status, role)

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-0">
        {MAIN_STEPS.map((step, index) => {
          const state: StepState =
            index <= currentIndex
              ? "completed"
              : index === actionableIndex
                ? "actionable"
                : "upcoming"

          return (
            // Mobile: marker and label in a row; desktop: stacked. The
            // connector lives inside the marker box with the circle, so
            // it stays on the circle's centerline whatever the label does.
            <div key={step.status} className="flex items-start gap-3 sm:flex-1 sm:flex-col sm:items-center sm:gap-2 sm:text-center">
              <div className="flex shrink-0 flex-col items-center sm:w-full sm:flex-row">
                {/* Desktop-only leading half-connector (invisible spacer on
                    the first step) that balances the trailing half so the
                    circle is centered. Hidden on mobile. */}
                <div
                  aria-hidden="true"
                  className={cn(
                    "hidden sm:block sm:h-px sm:w-auto sm:flex-1",
                    index > 0 && (index - 1 < currentIndex ? "bg-success" : "bg-border")
                  )}
                />
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
                    state === "completed" && "bg-success border-success text-white",
                    state === "actionable" && "bg-card border-success text-foreground border-2",
                    state === "upcoming" && "bg-muted border-border text-muted-foreground"
                  )}
                >
                  {state === "completed" ? <CheckIcon /> : index + 1}
                </span>

                {/* Trailing connector. On the last step it still renders
                    (to balance the desktop layout) but has no height or
                    color on mobile. */}
                <div
                  aria-hidden="true"
                  className={cn(
                    "w-px shrink-0 sm:h-px sm:w-auto sm:flex-1",
                    index < MAIN_STEPS.length - 1 && "h-4",
                    index < MAIN_STEPS.length - 1 && (index < currentIndex ? "bg-success" : "bg-border")
                  )}
                />
              </div>

              <span
                className={cn(
                  "pt-1 text-sm sm:pt-0",
                  state === "upcoming" ? "text-muted-foreground" : "font-medium"
                )}
              >
                {step.label}
              </span>
            </div>
          )
        })}
      </div>

      {status === "Payment Failed" && (
        <div className="border-destructive/30 bg-destructive-muted flex items-start gap-2.5 rounded-lg border p-3">
          <span className="bg-destructive flex size-7 shrink-0 items-center justify-center rounded-full text-white">
            <XIcon />
          </span>
          <div>
            <p className="text-destructive text-sm font-semibold">Payment Failed</p>
            <p className="text-muted-foreground text-xs">
              Payment for this order did not succeed. It won&apos;t proceed to Paid, Shipped, or
              Completed.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
