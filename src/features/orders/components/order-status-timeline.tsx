import { cn } from "@/utils/utils"
import type { OrderStatus } from "../types"
import type { UserRole } from "@/features/auth/types"

interface OrderStatusTimelineProps {
  status: OrderStatus
  /** Whose view this is being rendered for — determines which upcoming
   *  step (if any) is this user's own next action, per Refinement 15. */
  role: UserRole
  className?: string
}

// The four states that make up the SUCCESSFUL order lifecycle, in
// order. "Payment Failed" is deliberately NOT a fifth entry here — per
// the spec, it's an alternative terminal state branching off the
// payment stage, not a step that can follow Completed. It's rendered
// separately, below, only when status === 'Payment Failed'.
const MAIN_STEPS: { status: Exclude<OrderStatus, "Payment Failed">; label: string }[] = [
  { status: "Pending", label: "Pending Payment" },
  { status: "Paid", label: "Paid" },
  { status: "Shipped", label: "Shipped" },
  { status: "Completed", label: "Completed" },
]

type StepState = "completed" | "actionable" | "upcoming"

// Refinement 15: the highlighted state must mean "an action is available
// to *this* viewer at this stage", not "this is the current DB status" —
// those are different questions. The current status itself already
// happened, so it renders as completed/checkmarked like every prior
// stage; only the stage the current user can still act on gets the
// green-border "actionable" treatment. Mirrors the exact same role gate
// as the real actions: ShipOrderButton only renders for a Supplier when
// status === 'Paid' (order-fulfilled screen / supplier page), and
// CompleteOrderButton only renders for a Reseller when status ===
// 'Shipped' — this is a read of that same rule, not a new one.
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

// Single source of truth for "where does this order stand" — both
// ResellerOrderDetail and the supplier order detail page render this
// same component from the same `status` (with their own `role`), so the
// two role-specific views can never visually disagree about which
// stages are done — only about which remaining stage, if any, is theirs
// to act on. Purely a read of the existing OrderStatus value and the
// existing action-visibility rule; introduces no new status and makes
// no transition decision of its own.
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
            // Step = [marker][label] on mobile (row), stacked as
            // [marker]/[label] on desktop (column). The marker is its
            // own flex-col/flex-row sub-tree containing ONLY the circle
            // and (when there's a next step) the connector — the
            // connector is a flex sibling of the circle inside this
            // narrow marker box, never a sibling of the label. That's
            // what locks the connector to the circle's centerline
            // (items-center on the marker) and keeps it geometrically
            // independent of the label's width/wrapping, per the
            // Refinement 15A diagnosis.
            <div key={step.status} className="flex items-start gap-3 sm:flex-1 sm:flex-col sm:items-center sm:gap-2 sm:text-center">
              <div className="flex shrink-0 flex-col items-center sm:w-full sm:flex-row">
                {/* Desktop-only: a leading half-connector, the mirror
                    of the trailing one below. Colored when it's a real
                    segment (the transition INTO this circle); an
                    invisible flex-1 spacer of the same width for the
                    very first step, which has no such segment. Its
                    only job is to balance the trailing half so the
                    circle sits at the true horizontal center of its
                    column — the same center the label already uses via
                    the row's sm:items-center — instead of flush to the
                    column's left edge. Hidden on mobile, where the
                    connector/marker geometry from Refinement 15B is
                    left untouched. */}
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

                {/* Trailing connector — same geometry as Refinement 15B
                    (fixed-length on mobile, flex-1 on desktop), except
                    the mobile height (`h-4`) and color are now only
                    applied when a real next step exists; for the last
                    step the div still renders (so its `sm:flex-1`
                    keeps balancing the leading half above on desktop)
                    but collapses to zero height with no color on
                    mobile, so nothing appears below the final circle —
                    identical mobile result to before. */}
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
              Payment for this order did not succeed. It won't proceed to Paid, Shipped, or
              Completed.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
