import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

interface PolicySection {
  title: string
  points: string[]
}

// User-facing explanation of how VintAI's marketplace actually works —
// deliberately restates only rules that already exist elsewhere in the
// product (sign-up's role choice, supplier_verification_status's own
// states, Buy Now's fixed-price/reseller-only gate, live-session
// grading) in plain language, and invents nothing (no returns/disputes/
// fees/warranties policy exists in the product, so none is described
// here). Not a legal document — an orientation page for a new user.
const SECTIONS: PolicySection[] = [
  {
    title: "1. Accounts & Roles",
    points: [
      "VintAI has two account types: Supplier and Reseller.",
      "Suppliers sell inventory on VintAI. Resellers purchase inventory on VintAI.",
      "Each email address can be used for only one VintAI account.",
      "The same email address cannot be used to create both a Supplier account and a Reseller account.",
      "Accounts do not switch roles after creation. Sign up under the role you intend to use.",
    ],
  },
  {
    title: "2. Supplier Verification",
    points: [
      "A new Supplier account starts in a Pending review state after sign-up.",
      "VintAI reviews each Supplier application before it can act as a supplier on the marketplace.",
      "A Pending application is reviewed and becomes either Verified or Rejected.",
      "Supplier-side marketplace actions (listing inventory, going live) require a Verified account.",
      "Reseller accounts are not reviewed this way; supplier verification only applies to Supplier accounts.",
    ],
  },
  {
    title: "3. Purchasing",
    points: [
      "VintAI is a fixed-price marketplace. Every listing has a set price in GBP.",
      "Only Reseller accounts can make purchases.",
      "Purchases are made through Buy Now.",
      "VintAI does not currently use auctions, shopping carts, or purchase reservations.",
    ],
  },
  {
    title: "4. Live Commerce & AI Grading",
    points: [
      "Suppliers can present their inventory to resellers through live video sessions.",
      "Every listing is declared by its supplier as Grade A or Grade B.",
      "During a live session, VintAI uses AI-assisted grading to help verify that the item being presented matches its declared grade.",
      "AI grading is a verification aid, not a guarantee of an item's condition, and it does not add any grade beyond A or B. It supports the supplier's declared grade and doesn't replace the supplier's own responsibility for describing their inventory accurately.",
    ],
  },
  {
    title: "5. Orders",
    points: [
      "The order flow is: Buy → Payment → Order → Shipped.",
      "A reseller places an order with Buy Now and pays for it.",
      "Once payment succeeds, an order is created for the supplier to ship.",
      "The supplier then ships the order.",
      "Once the reseller receives the shipment, the order is completed.",
    ],
  },
  {
    title: "6. Marketplace Expectations",
    points: [
      "Suppliers are expected to list accurate quantities, pricing, and declared grades, and to fulfil paid orders promptly.",
      "Resellers are expected to complete payment for orders they place.",
      "Both suppliers and resellers are expected to engage respectfully during live sessions and all other marketplace interactions.",
    ],
  },
]

export default function PoliciesPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-xl font-bold">Policies & Marketplace Guide</h1>
        <p className="text-muted-foreground text-sm">
          How accounts, verification, purchasing, live sessions, and orders work on VintAI.
        </p>
      </div>

      {SECTIONS.map((section) => (
        <Card key={section.title}>
          <CardHeader>
            <CardTitle className="text-base">{section.title}</CardTitle>
          </CardHeader>
          <CardContent className="pb-5">
            <ul className="flex flex-col gap-2 text-sm leading-relaxed">
              {section.points.map((point) => (
                <li key={point} className="flex gap-2">
                  <span className="text-muted-foreground mt-1.5 size-1 shrink-0 rounded-full bg-current" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
