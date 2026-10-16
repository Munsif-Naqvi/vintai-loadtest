import { FilterBar } from "@/components/ui/filter-bar"
import {
  ORDER_SEARCH_MAX_LENGTH,
  RESELLER_ORDER_STATUS_FILTERS,
  buildResellerOrdersHref,
  hasActiveResellerOrderFilters,
  orderStatusParam,
  type ResellerOrderFilters as Filters,
} from "../validation/reseller-order-filters"

interface ResellerOrderFiltersProps {
  filters: Filters
}

// Status chips and a search (order number or listing title) for My
// Orders. Every control keeps the other filter.
export function ResellerOrderFilters({ filters }: ResellerOrderFiltersProps) {
  const options = [
    { label: "All", href: buildResellerOrdersHref({ ...filters, status: null }), active: filters.status === null },
    ...RESELLER_ORDER_STATUS_FILTERS.map((option) => ({
      label: option.label,
      href: buildResellerOrdersHref({ ...filters, status: option.status }),
      active: filters.status === option.status,
    })),
  ]

  return (
    <FilterBar
      optionsLabel="Filter by order status"
      options={options}
      action="/reseller/orders"
      hiddenFields={{ status: orderStatusParam(filters.status) }}
      search={{
        name: "q",
        label: "Search orders by order number or item",
        placeholder: "Order number or item",
        defaultValue: filters.query,
        maxLength: ORDER_SEARCH_MAX_LENGTH,
      }}
      resetHref={hasActiveResellerOrderFilters(filters) ? buildResellerOrdersHref({}) : null}
    />
  )
}
