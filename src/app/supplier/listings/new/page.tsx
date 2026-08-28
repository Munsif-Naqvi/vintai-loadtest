import Link from 'next/link'
import { CreateListingForm } from '@/features/listings/components/create-listing-form'

// Restyled for Stage 5 (supplier listings UI migration), using the
// approved wireframe's listing-create screen (back-link + narrow-column
// form) as visual reference. Rendered inside AppShell, which already
// provides the page's outer <main>/max-width/padding — this page
// returns a plain narrow container rather than a second nested <main>,
// matching the convention Stage 3 established. CreateListingForm's own
// fields/validation/action are unchanged.
//
// Refinement 6 (2026-08-28): copy updated — a listing created here can
// now be Published directly (CreateListingForm's own "Save as
// Draft"/"Publish" pair), not only ever created as a Draft, and the
// same page also handles its photos once created (no separate step).
// Default behavior (Draft, publish later) is still fully preserved —
// this only describes the added choice, doesn't remove it.
export default function NewListingPage() {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      <Link
        href="/supplier/listings"
        className="text-muted-foreground hover:text-foreground w-fit text-sm underline-offset-4 hover:underline"
      >
        ← Back to Listings
      </Link>

      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">Create listing</h1>
        <p className="text-muted-foreground text-sm">
          Fill in the details, add photos, then save as a draft or publish right away.
        </p>
      </div>

      <CreateListingForm />
    </div>
  )
}
