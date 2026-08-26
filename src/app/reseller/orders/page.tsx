import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getResellerOrders } from '@/features/orders/queries/get-reseller-orders'
import { ResellerOrderList } from '@/features/orders/components/reseller-order-list'

// Kept thin, per Stage 2's explicit architecture goal:
// app route -> orders feature components -> shared UI primitives.
// The shell (nav/header) is already applied via reseller/layout.tsx
// (Stage 1B) — this file renders only the page's own content region.
// Authentication/authorization are enforced by the existing Proxy +
// authorizeRoute() before this page ever renders, unchanged from
// before this migration.
export default async function ResellerOrdersPage() {
  const profile = await getCurrentUserProfile()

  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  const supabase = await createClient()
  // getResellerOrders is completely unchanged — same RLS-backed query
  // as before this migration, only how its result is rendered changed.
  const orders = await getResellerOrders(supabase)

  return (
    <div className="flex flex-col gap-1.5">
      <h1 className="text-xl font-bold">My Orders</h1>
      <p className="text-muted-foreground mb-4 text-sm">
        Every order you've placed, newest first.
      </p>
      <ResellerOrderList orders={orders} />
    </div>
  )
}