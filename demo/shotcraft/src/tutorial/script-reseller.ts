// The reseller tutorial (mobile browser), beat by beat, over the states in
// capture-reseller.json (scripts/capture-reseller.mjs). Same beat format as
// the supplier tutorial (script.ts).
import type { Beat, Box, Chapter } from './script'

// The menu button sits in the sticky header: the same place on screen at any scroll.
const MENU: Box = { x: 338, y: 6, w: 44, h: 44, fixed: true } // r1-dash:menu
const menu = (state: string, caption: string): Beat => ({ state, dur: 76, caption, focus: MENU, tap: MENU, zoom: 1.2 })

export const CHAPTERS: Chapter[] = [
  {
    key: 'find', number: 1, title: 'Finding bales', short: 'Find',
    points: ['Browse every listing', 'Read a listing’s details', 'Discover suppliers'],
    beats: [
      { state: 'r1-dash', dur: 104, caption: 'This is your Dashboard: what you’ve spent and your orders, at a glance.', focus: 'stats' },
      { state: 'r1-dash', dur: 90, caption: 'Your latest orders show here too.', focus: 'recent' },
      menu('r1-dash', 'Everything else is in the menu.'),
      { state: 'r1-menu', dur: 66, caption: 'Tap Listings.', focus: 'link', tap: 'link', zoom: 1.2 },
      { state: 'r1-listings', dur: 100, caption: 'Listings shows every bale on VintAI, from every supplier.' },
      { state: 'r1-listings', dur: 90, caption: 'Search by brand, item or category.', focus: 'search', zoom: 1.3 },
      { state: 'r1-listings', dur: 96, caption: 'Or narrow it down with filters: category, grade, price, brand.', focus: 'filters', tap: 'category', zoom: 1.3 },
      { state: 'r1-category', dur: 96, caption: 'Each filter opens a list. Pick one to see only those bales.', focus: 'option' },
      { state: 'r1-listings', dur: 104, caption: 'LIVE NOW means the bale is on camera right now.', focus: 'live', zoom: 1.4 },
      { state: 'r1-listings', dur: 72, caption: 'Tap a bale to open it.', focus: 'card', tap: 'card', zoom: 1.15 },
      { state: 'r1-listing', dur: 96, caption: 'A listing starts with its photos.', focus: 'photos' },
      { state: 'r1-listing', dur: 110, caption: 'The fixed price per bale, the price per piece, and how many bales are left.', focus: ['price', 'available'], zoom: 1.2 },
      { state: 'r1-listing', dur: 104, caption: 'The supplier’s declared grade, and how many pieces are in each bale.', focus: 'grade', zoom: 1.25 },
      { state: 'r1-listing', dur: 110, caption: 'Buy now stays at the bottom of the screen. Choose how many bales first.', focus: ['qty', 'buy'], zoom: 1.2 },
      { state: 'r1-listing', dur: 100, caption: 'Further down: reviews from other buyers, and more from this supplier.', focus: ['reviews', 'more'] },
      menu('r1-listing', 'Suppliers have their own pages too. Open the menu.'),
      { state: 'r1-menu2', dur: 66, caption: 'Tap Suppliers.', focus: 'link', tap: 'link', zoom: 1.2 },
      { state: 'r1-suppliers', dur: 100, caption: 'Every supplier, with a look at their stock.', focus: 'card' },
      { state: 'r1-suppliers', dur: 96, caption: 'Search by name, or show only who’s live now.', focus: ['search', 'livenow'], zoom: 1.25 },
      { state: 'r1-suppliers', dur: 70, caption: 'Tap a supplier to see their page.', focus: 'name', tap: 'name', zoom: 1.25 },
      { state: 'r1-supplier', dur: 104, caption: 'If they’re on air, their live session is right at the top.', focus: 'session' },
      { state: 'r1-supplier', dur: 96, caption: 'Below it, all their listings.', focus: 'listings' },
    ],
  },
  {
    key: 'live', number: 2, title: 'Watching live and buying', short: 'Live & buy',
    points: ['Join a live session', 'See the AI grade', 'Buy and check out'],
    beats: [
      menu('r1-supplier', 'Every live session is in one place. Open the menu.'),
      { state: 'r2-menu', dur: 66, caption: 'Tap Live.', focus: 'link', tap: 'link', zoom: 1.2 },
      { state: 'r2-live', dur: 104, caption: 'Live Now lists the suppliers on camera right now.', focus: 'session' },
      { state: 'r2-live', dur: 70, caption: 'Tap a session to join.', focus: 'session', tap: 'session', zoom: 1.2 },
      { state: 'r2-watch', dur: 110, caption: 'You’re watching live. The supplier shows each bale on camera.', focus: 'video' },
      { state: 'r2-watch', dur: 130, caption: 'VintAI’s AI checks the bale against its declared grade. Here: Grade B, a match.', focus: 'grade', zoom: 1.45 },
      { state: 'r2-watch', dur: 76, caption: 'You can see how many others are watching.', focus: 'watching', zoom: 1.5 },
      { state: 'r2-watch', dur: 104, caption: 'Below the video: the bale on screen now, its price and what’s left.', focus: 'onscreen' },
      { state: 'r2-watch', dur: 84, caption: 'Like what you see? Tap Buy now.', focus: 'buy', tap: 'buy', zoom: 1.3 },
      { state: 'r2-checkout', dur: 100, caption: 'Checkout. Check the bale and the total.', focus: 'summary', zoom: 1.25 },
      { state: 'r2-checkout', dur: 104, caption: 'Enter who it’s for, and the country.', focus: ['recipientName', 'country'], zoom: 1.2, swap: { state: 'r2-checkout-who', at: 44 } },
      { state: 'r2-checkout-who', dur: 110, caption: 'Then a phone number and the address.', focus: ['r2-checkout-filled:phone', 'r2-checkout-filled:postalCode'], swap: { state: 'r2-checkout-filled', at: 40 } },
      { state: 'r2-checkout-filled', dur: 84, caption: 'Tap Continue to Payment.', focus: 'continue', tap: 'continue', zoom: 1.3 },
      { state: 'r2-confirmed', dur: 140, caption: 'You pay by card on the next screen, handled securely by Stripe. Then: Order confirmed.', focus: 'result' },
      { state: 'r2-confirmed', dur: 150, caption: 'Straight away you get an email with your receipt and every detail of the order.', notify: { kind: 'placed', at: 16, hold: 116 } },
    ],
  },
  {
    key: 'orders', number: 3, title: 'Your orders', short: 'Orders',
    points: ['Track your orders', 'Confirm it arrived', 'Leave a review'],
    beats: [
      menu('r2-confirmed', 'Your orders are under My Orders. Open the menu.'),
      { state: 'r3-menu', dur: 66, caption: 'Tap My Orders.', focus: 'link', tap: 'link', zoom: 1.2 },
      { state: 'r3-orders', dur: 100, caption: 'Every order you’ve placed, newest first.', focus: 'new' },
      { state: 'r3-orders', dur: 96, caption: 'Filter by status, or search by order number.', focus: ['filters', 'search'], zoom: 1.2 },
      { state: 'r3-orders', dur: 100, caption: 'Your new order is Paid. The supplier ships it next.', focus: 'status', zoom: 1.5 },
      { state: 'r3-orders', dur: 140, caption: 'When it ships, you get an email, and it shows as Shipped.', focus: 'status', zoom: 1.5, swap: { state: 'r3-orders-shipped', at: 30 }, notify: { kind: 'shipped', at: 14, hold: 104 } },
      { state: 'r3-orders-shipped', dur: 76, caption: 'Tap the order to open it.', focus: 'new', tap: 'new', zoom: 1.2 },
      { state: 'r3-order', dur: 100, caption: 'The order: its number, the bale and what you paid.', focus: 'head' },
      { state: 'r3-order', dur: 104, caption: 'Where it’s at: placed, paid, shipped, completed.', focus: 'timeline' },
      { state: 'r3-order', dur: 84, caption: 'And where it’s going.', focus: 'shipto' },
      { state: 'r3-order', dur: 116, caption: 'When the bale arrives, tap Mark as Completed.', focus: 'completion', tap: 'complete', zoom: 1.2 },
      { state: 'r3-confirm', dur: 96, caption: 'Confirm it arrived. This can’t be undone.', focus: 'confirm', tap: 'confirm', zoom: 1.25 },
      { state: 'r3-completed', dur: 136, caption: 'Completed. You and the supplier both get an email.', focus: 'head', notify: { kind: 'completed', at: 20, hold: 96 } },
      { state: 'r3-completed', dur: 104, caption: 'Every stage emails you: order placed, shipped and completed.', focus: 'timeline' },
      { state: 'r3-completed', dur: 104, caption: 'Now review the purchase: rate the listing and the supplier.', focus: 'review' },
      { state: 'r3-completed', dur: 90, caption: 'Tap the stars. Five is best.', focus: 'lstars', tap: 'l5', tapAt: 44, zoom: 1.35, swap: { state: 'r3-review-lstar', at: 50 } },
      { state: 'r3-review-lstar', dur: 100, caption: 'Add a few words if you like. They help other buyers.', focus: 'r3-completed:ltext', zoom: 1.3, swap: { state: 'r3-review-listing', at: 36 } },
      { state: 'r3-review-listing', dur: 76, caption: 'Then rate the supplier: communication, packing, dispatch.', focus: 'r3-completed:sstars', tap: 'r3-completed:s5', tapAt: 40, zoom: 1.3, swap: { state: 'r3-review-sstar', at: 46 } },
      { state: 'r3-review-sstar', dur: 84, caption: 'Then rate the supplier: communication, packing, dispatch.', focus: 'r3-completed:stext', zoom: 1.3, swap: { state: 'r3-review-filled', at: 30 } },
      { state: 'r3-review-filled', dur: 80, caption: 'Tap Post review.', focus: 'post', tap: 'post', zoom: 1.3 },
      { state: 'r3-reviewed', dur: 130, caption: 'Posted. Reviews are public, show only your first letter, and can’t be edited.', focus: 'posted' },
    ],
  },
]
