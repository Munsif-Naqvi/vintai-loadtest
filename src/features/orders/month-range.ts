// Deliberately generic — not "current month" specific. This is the
// piece a future "previous month" / "specific month" / date-range GMV
// feature would reuse directly; getSupplierMonthlyGmv (below) is the
// only thing that currently calls getCurrentMonthRange() specifically.
export interface MonthRange {
  start: Date
  end: Date
  label: string
}

// UTC boundaries — no explicit timezone convention exists elsewhere in
// this project (orders.created_at is timestamptz, stored/compared in
// UTC regardless of session timezone), so UTC is used here as the
// simplest, most defensible default absent any other established
// convention. Flagged as an assumption in this milestone's report.
//
// Exclusive upper bound (end is the first instant of the NEXT month,
// compared with `<` in the SQL function) — this is what makes an order
// placed at 23:59:59 UTC on the last day of a month count for that
// month and never spill into the next one.
export function getCurrentMonthRange(referenceDate: Date = new Date()): MonthRange {
  const year = referenceDate.getUTCFullYear()
  const month = referenceDate.getUTCMonth()

  const start = new Date(Date.UTC(year, month, 1))
  const end = new Date(Date.UTC(year, month + 1, 1))

  const label = start.toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

  return { start, end, label }
}