export interface MonthRange {
  start: Date
  end: Date
  label: string
}

// UTC boundaries (no other timezone convention exists). The end is the
// first instant of next month, compared with `<`, so 23:59:59 on the
// last day stays in its month.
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