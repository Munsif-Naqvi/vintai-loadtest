interface OrderResultDisplayProps {
  status: 'Paid' | 'Payment Failed'
}

// Exact wording specified for this milestone. The backend/webhook is
// authoritative — this component only ever renders a status already
// confirmed by the database, never something inferred client-side.
export function OrderResultDisplay({ status }: OrderResultDisplayProps) {
  if (status === 'Paid') {
    return (
      <div className="rounded-md border border-input p-4">
        <p className="text-base font-medium text-emerald-600">Order confirmed</p>
      </div>
    )
  }

  return (
    <div className="rounded-md border border-input p-4">
      <p className="text-base font-medium text-destructive">Payment could not be completed</p>
    </div>
  )
}