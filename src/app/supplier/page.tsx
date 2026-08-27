import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { LogoutButton } from '@/features/auth/components/logout-button'
import { createClient } from '@/lib/supabase/server'
import { getCurrentMonthRange } from '@/features/orders/month-range'
import { getSupplierMonthlyGmv } from '@/features/orders/queries/get-supplier-monthly-gmv'
import { getSupplierOrders } from '@/features/orders/queries/get-supplier-orders'
import { getOrdersAwaitingShipment, getRecentOrders } from '@/features/orders/dashboard-orders'
import { getMyListings } from '@/features/listings/queries/get-my-listings'
import { getListingStats } from '@/features/listings/supplier-listings-stats'
import { getMyLiveSessions } from '@/features/live-sessions/queries/get-my-live-sessions'
import { getCurrentLiveSession, getUpcomingLiveSessions } from '@/features/live-sessions/session-groups'
import { getActivePresentation } from '@/features/presentations/queries/get-presenting-context'
import { getLiveSessionViewerCount } from '@/features/live-sessions/actions/viewer-presence'
import { formatPrice } from '@/lib/currency'

const RECENT_ORDERS_LIMIT = 5

// Authentication and authorization for this route are already enforced by
// the Proxy + authorizeRoute() before this page ever renders. This page
// does not re-check role or verification status — it only reads the
// profile the Proxy already confirmed access for.
//
// Pre-Stage 6 data preparation: fetches the additional data the approved
// dashboard wireframe needs (published-listing/in-stock counts, orders
// awaiting shipment, recent orders, current + upcoming live sessions),
// on top of the pre-existing GMV section. Every value below comes from
// an existing, unmodified query/action — getMyListings, getMyLiveSessions,
// getSupplierOrders, getSupplierMonthlyGmv, getActivePresentation, and
// getLiveSessionViewerCount all already existed for other features; this
// page only calls them and derives simple counts/groupings via the new
// pure helpers (getListingStats, getOrdersAwaitingShipment/
// getRecentOrders, getCurrentLiveSession/getUpcomingLiveSessions) — no
// new database query, RPC, or stored counter was added anywhere. GMV
// itself is untouched: still derived on demand via the existing RPC.
//
// This is deliberately NOT the Stage 6 visual redesign — the new data is
// rendered in the same plain style the pre-existing GMV block already
// used, only to prove the data layer is wired correctly end-to-end.
export default async function SupplierPage() {
  const profile = await getCurrentUserProfile()

  // Defensive only: the Proxy guarantees an authorized Supplier profile
  // reaches this point, so this isn't a second authorization policy —
  // just a guard against rendering with no data if that invariant is
  // ever violated.
  if (!profile) {
    return (
      <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-4">
        <p className="text-sm text-muted-foreground">
          Unable to load your profile.
        </p>
      </main>
    )
  }

  // Every fetch below is gated on Verified status, mirroring the exact
  // condition the pre-existing GMV fetch already used — a supplier who
  // isn't Verified can't publish listings, go live, or receive orders
  // (see authorization.md), so none of this data is fetched for one at
  // all, same as GMV before this change.
  const isVerified = profile.supplier_verification_status === 'Verified'
  const monthRange = getCurrentMonthRange()

  let gmv: number | null = null
  let publishedCount = 0
  let itemsInStock = 0
  let ordersAwaitingShipmentCount = 0
  let recentOrders: Awaited<ReturnType<typeof getSupplierOrders>> = []
  let currentLiveSession: Awaited<ReturnType<typeof getMyLiveSessions>>[number] | null = null
  let currentPresentationListingTitle: string | null = null
  let currentLiveViewerCount: number | null = null
  let upcomingLiveSessions: Awaited<ReturnType<typeof getMyLiveSessions>> = []

  if (isVerified) {
    const supabase = await createClient()

    const [gmvResult, listings, liveSessions, orders] = await Promise.all([
      getSupplierMonthlyGmv(supabase, monthRange),
      getMyListings(supabase, profile.id),
      getMyLiveSessions(supabase, profile.id),
      getSupplierOrders(supabase),
    ])

    gmv = gmvResult

    const listingStats = getListingStats(listings)
    publishedCount = listingStats.publishedCount
    itemsInStock = listingStats.itemsInStock

    ordersAwaitingShipmentCount = getOrdersAwaitingShipment(orders).length
    recentOrders = getRecentOrders(orders, RECENT_ORDERS_LIMIT)

    currentLiveSession = getCurrentLiveSession(liveSessions)
    upcomingLiveSessions = getUpcomingLiveSessions(liveSessions)

    if (currentLiveSession) {
      const [activePresentation, viewerCount] = await Promise.all([
        getActivePresentation(supabase, currentLiveSession.id),
        getLiveSessionViewerCount(currentLiveSession.id),
      ])

      currentPresentationListingTitle = activePresentation
        ? (listings.find((listing) => listing.id === activePresentation.listing_id)?.title ?? null)
        : null
      currentLiveViewerCount = viewerCount
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Supplier</h1>
        <p className="text-sm text-muted-foreground">
          Role: {profile.role}
        </p>
        <p className="text-sm text-muted-foreground">
          Verification status: {profile.supplier_verification_status}
        </p>
      </div>

      {gmv !== null && (
        <div className="flex flex-col gap-1 rounded-md border border-input p-4">
          <h2 className="text-sm font-medium text-muted-foreground">{monthRange.label} GMV</h2>
          <p className="text-2xl font-semibold">{formatPrice(gmv)}</p>
        </div>
      )}

      {isVerified && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1 rounded-md border border-input p-4">
              <h2 className="text-xs font-medium text-muted-foreground">Published Listings</h2>
              <p className="text-xl font-semibold">{publishedCount}</p>
            </div>
            <div className="flex flex-col gap-1 rounded-md border border-input p-4">
              <h2 className="text-xs font-medium text-muted-foreground">Items In Stock</h2>
              <p className="text-xl font-semibold">{itemsInStock}</p>
            </div>
            <div className="flex flex-col gap-1 rounded-md border border-input p-4">
              <h2 className="text-xs font-medium text-muted-foreground">Orders To Ship</h2>
              <p className="text-xl font-semibold">{ordersAwaitingShipmentCount}</p>
            </div>
          </div>

          <div className="flex flex-col gap-1 rounded-md border border-input p-4">
            <h2 className="text-sm font-medium text-muted-foreground">Live now</h2>
            {currentLiveSession ? (
              <>
                <p className="text-sm font-medium">{currentLiveSession.title}</p>
                <p className="text-xs text-muted-foreground">
                  {currentPresentationListingTitle
                    ? `Presenting: ${currentPresentationListingTitle}`
                    : 'Nothing presenting yet'}
                  {currentLiveViewerCount !== null && ` · ${currentLiveViewerCount} watching`}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">No live session right now.</p>
            )}
          </div>

          <div className="flex flex-col gap-1 rounded-md border border-input p-4">
            <h2 className="text-sm font-medium text-muted-foreground">Upcoming Sessions</h2>
            {upcomingLiveSessions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No upcoming sessions scheduled.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {upcomingLiveSessions.map((session) => (
                  <li key={session.id} className="text-sm">
                    {session.title}{' '}
                    <span className="text-xs text-muted-foreground">
                      ({new Date(session.scheduled_start_at).toLocaleString()})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-col gap-1 rounded-md border border-input p-4">
            <h2 className="text-sm font-medium text-muted-foreground">Recent Orders</h2>
            {recentOrders.length === 0 ? (
              <p className="text-sm text-muted-foreground">No orders yet.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {recentOrders.map((order) => (
                  <li key={order.id} className="text-sm">
                    {order.order_number} · {order.listing_title}{' '}
                    <span className="text-xs text-muted-foreground">({order.status})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      <LogoutButton />
    </main>
  )
}