import type { OrderStatus } from '../types'

// Filters for the reseller's My Orders page (/reseller/orders). All state
// lives in the URL, e.g. /reseller/orders?status=payment_failed&q=VNT-1042,
// so filters survive refresh, sharing and back/forward.

// URL value -> stored status, in lifecycle order (the order of the chips).
// Labels match OrderStatusPill ("Pending" displays as "Pending Payment").
export const RESELLER_ORDER_STATUS_FILTERS = [
  { param: 'pending', status: 'Pending', label: 'Pending Payment' },
  { param: 'paid', status: 'Paid', label: 'Paid' },
  { param: 'shipped', status: 'Shipped', label: 'Shipped' },
  { param: 'completed', status: 'Completed', label: 'Completed' },
  { param: 'payment_failed', status: 'Payment Failed', label: 'Payment Failed' },
] as const satisfies readonly { param: string; status: OrderStatus; label: string }[]

// Same cap as marketplace search.
export const ORDER_SEARCH_MAX_LENGTH = 100

export interface ResellerOrderFilters {
  // null = every status.
  status: OrderStatus | null
  // Matches the order number or the listing title saved on the order.
  query: string | null
}

type RawParams = Record<string, string | string[] | undefined>

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

// Unknown values are ignored (treated as "all"), never an error.
export function parseResellerOrderFilters(raw: RawParams): ResellerOrderFilters {
  const statusParam = first(raw.status)
  const status = RESELLER_ORDER_STATUS_FILTERS.find((option) => option.param === statusParam)?.status ?? null

  const query = Array.from((first(raw.q) ?? '').trim().replace(/\s+/g, ' '))
    .slice(0, ORDER_SEARCH_MAX_LENGTH)
    .join('')
    .trim()

  return { status, query: query === '' ? null : query }
}

export function hasActiveResellerOrderFilters(filters: ResellerOrderFilters): boolean {
  return filters.status !== null || filters.query !== null
}

export function orderStatusParam(status: OrderStatus | null): string | null {
  return RESELLER_ORDER_STATUS_FILTERS.find((option) => option.status === status)?.param ?? null
}

// Defaults are left out, so no filters is plain /reseller/orders (the
// reset link).
export function buildResellerOrdersHref(filters: Partial<ResellerOrderFilters>): string {
  const params = new URLSearchParams()
  const status = orderStatusParam(filters.status ?? null)
  if (status) params.set('status', status)
  if (filters.query) params.set('q', filters.query)
  const search = params.toString()
  return search ? `/reseller/orders?${search}` : '/reseller/orders'
}
