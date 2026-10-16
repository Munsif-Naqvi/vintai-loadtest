import { FilterBar } from "@/components/ui/filter-bar"
import { LISTING_CATEGORIES } from "../validation/create-listing"
import { SEARCH_QUERY_MAX_LENGTH } from "../validation/search-listings"
import {
  SUPPLIER_LISTING_STATUS_FILTERS,
  buildSupplierListingsHref,
  hasActiveSupplierListingFilters,
  statusParam,
  type SupplierListingFilters as Filters,
} from "../validation/supplier-listing-filters"

interface SupplierListingFiltersProps {
  filters: Filters
}

// Status chips, a title search and a category dropdown for the
// supplier's own listings. Every control keeps the other filters.
export function SupplierListingFilters({ filters }: SupplierListingFiltersProps) {
  const options = [
    { label: "All", href: buildSupplierListingsHref({ ...filters, status: null }), active: filters.status === null },
    ...SUPPLIER_LISTING_STATUS_FILTERS.map((option) => ({
      label: option.label,
      href: buildSupplierListingsHref({ ...filters, status: option.status }),
      active: filters.status === option.status,
    })),
  ]

  return (
    <FilterBar
      optionsLabel="Filter by status"
      options={options}
      action="/supplier/listings"
      hiddenFields={{ status: statusParam(filters.status) }}
      search={{
        name: "q",
        label: "Search your listings by title",
        placeholder: "Search by title",
        defaultValue: filters.query,
        maxLength: SEARCH_QUERY_MAX_LENGTH,
      }}
      select={{
        name: "category",
        label: "Filter by category",
        allLabel: "All categories",
        options: LISTING_CATEGORIES,
        value: filters.category,
      }}
      resetHref={hasActiveSupplierListingFilters(filters) ? buildSupplierListingsHref({}) : null}
    />
  )
}
