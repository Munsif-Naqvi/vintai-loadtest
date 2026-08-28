'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useActionState, useEffect } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Card, CardContent } from '@/components/ui/card'
import { createListing } from '../actions/create-listing'
import { LISTING_CATEGORIES } from '../validation/create-listing'
import type { CreateListingResult } from '../types'

// Mirrors CheckoutFlow's own local styling constant (Stage 4) — there is
// no components/ui/select.tsx primitive in this project, so the native
// <select>/<textarea> below are hand-styled to match Input's own class
// string rather than introducing a new shared primitive for this stage.
const NATIVE_FIELD_CLASS =
  'w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-sm'

// Connected to the createListing Server Action via useActionState,
// mirroring SignUpForm/SignInForm's architecture. createListing's
// signature already matches (previousState, formData) => Promise<Result>,
// so it's passed directly with no adapter needed.
//
// Restyled for Stage 5 (supplier listings UI migration) using the
// approved wireframe's listing-create screen as visual reference, with
// field order matched to the wireframe's own grouping (Title -> Brand/
// Category -> Pieces per bale/Available quantity -> Price/Grade ->
// Description). One real adaptation from the wireframe, because the
// current implementation doesn't support it, not a styling choice:
// there is a single "Create Listing" action rather than the wireframe's
// "Save as draft"/"Publish" pair (createListing always creates a Draft;
// publishing is the separate, existing publishListing action, gated on
// Verified status). Every field, every validation rule, and the Server
// Action itself are unchanged from before this stage.
//
// Refinement 4 (2026-08-28): the wireframe's cover-photo dropzone still
// isn't reproduced directly on THIS form — a listing_media row's storage
// path is keyed by listing_id (see the listing_media migration), so a
// photo genuinely cannot be attached before the listing itself exists;
// building deferred/staged client-side uploads to work around that would
// be new upload plumbing, not reuse of the existing one. Instead, a
// successful create now continues straight into the new listing's Edit
// page, where the exact same upload/preview/cover/delete UI (
// ListingMediaManager, reused unmodified from the standalone /media
// route) renders inline — so adding photos is the very next step of one
// continuous flow, not a disconnected task reached later, even though
// it isn't literally inside this one form submission.
export function CreateListingForm() {
  const router = useRouter()
  const [state, formAction] = useActionState<CreateListingResult | null, FormData>(
    createListing,
    null
  )

  // Refinement 4 (2026-08-28): continues straight into the new listing's
  // Edit page, where photos are now managed inline (ListingMediaManager)
  // — createListing itself is otherwise unchanged, this only reads the
  // listingId it now returns. The success message + explicit link below
  // stay as a fallback for the moment before this fires (or if
  // navigation is somehow blocked), not a replacement for it.
  useEffect(() => {
    if (state?.success === true && state.listingId) {
      router.push(`/supplier/listings/${state.listingId}/edit`)
    }
  }, [state, router])

  return (
    <div className="flex flex-col gap-4">
      <Card className="py-5">
        <CardContent>
          <form action={formAction} className="flex flex-col gap-4">
            <Field label="Title" htmlFor="title" required>
              <Input id="title" name="title" type="text" required />
            </Field>

            <div className="grid grid-cols-1 gap-3 content:grid-cols-2">
              <Field label="Brand" htmlFor="brand" required>
                <Input id="brand" name="brand" type="text" required />
              </Field>

              <Field label="Category" htmlFor="category" required>
                <select
                  id="category"
                  name="category"
                  required
                  defaultValue=""
                  className={NATIVE_FIELD_CLASS}
                >
                  <option value="" disabled>
                    Select a category
                  </option>
                  {LISTING_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 content:grid-cols-2">
              <Field label="Pieces per bale" htmlFor="pieces_per_bale" required>
                <Input
                  id="pieces_per_bale"
                  name="pieces_per_bale"
                  type="number"
                  min={1}
                  step={1}
                  required
                />
              </Field>

              <Field label="Available bales" htmlFor="available_quantity" required>
                <Input
                  id="available_quantity"
                  name="available_quantity"
                  type="number"
                  min={0}
                  step={1}
                  required
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 content:grid-cols-2">
              <Field label="Price per bale (£)" htmlFor="price" required>
                <Input id="price" name="price" type="number" min={0} step={0.01} required />
              </Field>

              <Field label="Declared grade" htmlFor="declared_grade" required>
                <select
                  id="declared_grade"
                  name="declared_grade"
                  required
                  defaultValue=""
                  className={NATIVE_FIELD_CLASS}
                >
                  <option value="" disabled>
                    Select a grade
                  </option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                </select>
              </Field>
            </div>

            <Field label="Description" htmlFor="description">
              <textarea
                id="description"
                name="description"
                rows={4}
                className={`${NATIVE_FIELD_CLASS} min-h-20 resize-y py-2`}
              />
            </Field>

            <Button type="submit">Create Listing</Button>
          </form>
        </CardContent>
      </Card>

      {state?.success === true && (
        <div className="flex flex-col gap-2">
          <p role="status" className="text-success text-sm">
            Listing created as a draft. Continuing to add photos…
          </p>
          {state.listingId && (
            <Link
              href={`/supplier/listings/${state.listingId}/edit`}
              className={buttonVariants({ variant: 'outline', className: 'w-fit' })}
            >
              Add photos now
            </Link>
          )}
        </div>
      )}

      {state?.success === false && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
    </div>
  )
}
