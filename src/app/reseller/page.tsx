import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getResellerOrders } from '@/features/orders/queries/get-reseller-orders'
import {
  getOrdersAwaitingFulfillment,
  getOrdersReceived,
  getRecentOrders,
  getTotalOrdersCount,
  getTotalSpent,
} from '@/features/orders/hooks/reseller-dashboard'
import { ResellerRecentOrdersCard } from '@/features/orders/components/reseller-recent-orders-card'
import { StatCard } from '@/components/ui/stat-card'
import { formatPrice } from '@/lib/currency'

const RECENT_ORDERS_LIMIT = 5

function SectionHead({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="bg-primary h-[3px] w-4.5 rounded-full" />
      <p className="text-muted-foreground text-[11px] font-bold tracking-wide uppercase">{title}</p>
    </div>
  )
}

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page ever renders. This page
// does not re-check role — it only reads the profile the Proxy already
// confirmed access for.
//
// Reseller dashboard: structural/visual precedent is the supplier
// dashboard (src/app/supplier/page.tsx) — same StatCard row + Recent
// Orders card layout, adapted to reseller data. Unlike the supplier
// dashboard, resellers have no verification gate (Profile has no
// reseller_verification_status field — see features/auth/types.ts), so
// there's no unverified branch here.
//
// Every value comes from the existing getResellerOrders() query (same
// RLS-scoped read /reseller/orders already uses) plus pure derivations
// over its result (reseller-dashboard.ts) — no new query, no join, no
// new order state. "Suppliers who are currently live" is intentionally
// not built here; that's deferred per this refinement's scope.
export default async function ResellerPage() {
  const profile = await getCurrentUserProfile()

  // Defensive only: the Proxy guarantees an authorized Reseller profile
  // reaches this point, so this isn't a second authorization policy —
  // just a guard against rendering with no data if that invariant is
  // ever violated.
  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  const orders = await getResellerOrders(supabase)

  const totalSpent = getTotalSpent(orders)
  const totalOrdersCount = getTotalOrdersCount(orders)
  const ordersAwaitingFulfillmentCount = getOrdersAwaitingFulfillment(orders).length
  const ordersReceivedCount = getOrdersReceived(orders).length
  const recentOrders = getRecentOrders(orders, RECENT_ORDERS_LIMIT)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground text-sm">
          Welcome back, {profile.display_name ?? 'Reseller'}.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 content:grid-cols-4">
        <StatCard label="Total Spent" value={formatPrice(totalSpent)} accent />
        <StatCard label="Total Orders" value={totalOrdersCount} />
        <StatCard label="Awaiting Shipment" value={ordersAwaitingFulfillmentCount} />
        <StatCard label="Orders Completed" value={ordersReceivedCount} />
      </div>

      <div className="flex flex-col gap-3">
        <SectionHead title="Recent Orders" />
        <ResellerRecentOrdersCard orders={recentOrders} />
      </div>
    </div>
  )
}
