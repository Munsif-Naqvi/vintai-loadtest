'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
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
// Description). Two real adaptations from the wireframe, both because
// the current implementation doesn't support them, not styling
// choices: the wireframe's cover-photo dropzone is not reproduced here
// (createListing has no media/file handling at all — photos are a
// separate, existing flow on /supplier/listings/[id]/media, reachable
// only once the listing exists), and there is a single "Create
// Listing" action rather than the wireframe's "Save as draft"/
// "Publish" pair (createListing always creates a Draft; publishing is
// the separate, existing publishListing action, gated on Verified
// status). Every field, every validation rule, and the Server Action
// itself are unchanged from before this stage.
export function CreateListingForm() {
  const [state, formAction] = useActionState<CreateListingResult | null, FormData>(
    createListing,
    null
  )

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
        <p role="status" className="text-success text-sm">
          Listing created as a draft.
        </p>
      )}

      {state?.success === false && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
    </div>
  )
}
