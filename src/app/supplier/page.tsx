import { getCurrentUserProfile } from '@/features/auth/server/get-current-user-profile'
import { createClient } from '@/lib/supabase/server'
import { getCurrentMonthRange } from '@/features/orders/hooks/month-range'
import { getSupplierMonthlyGmv } from '@/features/orders/queries/get-supplier-monthly-gmv'
import { getSupplierOrders } from '@/features/orders/queries/get-supplier-orders'
import { getOrdersAwaitingShipment, getRecentOrders } from '@/features/orders/hooks/dashboard-orders'
import { getMyListings } from '@/features/listings/queries/get-my-listings'
import { getListingStats } from '@/features/listings/hooks/supplier-listings-stats'
import { getMyLiveSessions } from '@/features/live-sessions/queries/get-my-live-sessions'
import { getCurrentLiveSession, getUpcomingLiveSessions } from '@/features/live-sessions/hooks/session-groups'
import { getActivePresentation } from '@/features/presentations/queries/get-presenting-context'
import { getLiveSessionViewerCount } from '@/features/live-sessions/actions/viewer-presence'
import { getListingCoversByIds } from '@/features/listings/queries/get-listing-covers-by-ids'
import { formatPrice } from '@/lib/currency'
import { Card } from '@/components/ui/card'
import { StatCard } from '@/components/ui/stat-card'
import { LiveNowCard } from '@/features/live-sessions/components/live-now-card'
import { UpcomingSessionsCard } from '@/features/live-sessions/components/upcoming-sessions-card'
import { AwaitingShipmentCard } from '@/features/orders/components/awaiting-shipment-card'
import { RecentOrdersCard } from '@/features/orders/components/recent-orders-card'

const RECENT_ORDERS_LIMIT = 5

function SectionHead({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="bg-primary h-[3px] w-4.5 rounded-full" />
      <p className="text-muted-foreground text-[11px] font-bold tracking-wide uppercase">{title}</p>
    </div>
  )
}

// The proxy and authorizeRoute() already enforce access; this page
// doesn't re-check role or verification.
export default async function SupplierPage() {
  const profile = await getCurrentUserProfile()

  // Defensive guard only; the proxy guarantees a supplier profile.
  if (!profile) {
    return <p className="text-muted-foreground text-sm">Unable to load your profile.</p>
  }

  // Unverified suppliers can't publish, go live or receive orders, so
  // nothing is fetched for them.
  const isVerified = profile.supplier_verification_status === 'Verified'
  const monthRange = getCurrentMonthRange()

  let gmv: number | null = null
  let publishedCount = 0
  let itemsInStock = 0
  let ordersAwaitingShipmentCount = 0
  let recentOrders: Awaited<ReturnType<typeof getSupplierOrders>> = []
  let recentCoverUrlByListingId: Record<string, string> = {}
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

    const recentOrderCovers = await getListingCoversByIds(
      supabase,
      recentOrders.map((order) => order.listing_id)
    )
    recentCoverUrlByListingId = Object.fromEntries(
      recentOrderCovers.map((cover) => [
        cover.listing_id,
        supabase.storage.from('listing-media').getPublicUrl(cover.storage_path).data.publicUrl,
      ])
    )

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

  if (!isVerified) {
    return (
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <div>
          <h1 className="text-xl font-bold">Dashboard</h1>
          <p className="text-muted-foreground text-sm">
            Welcome back, {profile.display_name ?? 'Supplier'}.
          </p>
        </div>
        <Card className="p-5">
          <p className="text-sm font-semibold">Verification required</p>
          <p className="text-muted-foreground mt-1 text-sm">
            Your account is currently {profile.supplier_verification_status}. Once verified, this
            page will show your published listings, GMV, live sessions, and orders.
          </p>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground text-sm">
          Welcome back, {profile.display_name ?? 'Supplier'}.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 content:grid-cols-[2fr_1fr]">
        <LiveNowCard
          session={currentLiveSession}
          presentingListingTitle={currentPresentationListingTitle}
          viewerCount={currentLiveViewerCount}
        />
        <AwaitingShipmentCard count={ordersAwaitingShipmentCount} />
      </div>

      <div className="grid grid-cols-2 gap-3 content:grid-cols-4">
        <StatCard label="Published Listings" value={publishedCount} />
        <StatCard label={`${monthRange.label} GMV`} value={formatPrice(gmv ?? 0)} accent />
        <StatCard label="Items In Stock" value={itemsInStock} />
        <StatCard label="Orders To Ship" value={ordersAwaitingShipmentCount} />
      </div>

      <div className="flex flex-col gap-3">
        <SectionHead title="Upcoming Sessions" />
        <UpcomingSessionsCard sessions={upcomingLiveSessions} />
      </div>

      <div className="flex flex-col gap-3">
        <SectionHead title="Recent Orders" />
        <RecentOrdersCard
          orders={recentOrders}
          coverUrlByListingId={recentCoverUrlByListingId ?? {}}
        />
      </div>
    </div>
  )
}
