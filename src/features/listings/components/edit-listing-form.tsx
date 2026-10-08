'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Card, CardContent } from '@/components/ui/card'
import { updateListing } from '../actions/update-listing'
import { LISTING_CATEGORIES } from '../validation/create-listing'
import { PublishListingButton } from './publish-listing-button'
import { ArchiveListingButton } from './archive-listing-button'
import { RestoreListingButton } from './restore-listing-button'
import type { CreateListingResult, ListingDetail } from '../types'

interface EditListingFormProps {
  listing: ListingDetail
}

const NATIVE_FIELD_CLASS =
  'w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-sm'

// Mirrors CreateListingForm's useActionState architecture. updateListing
// needs the target listingId ahead of the (previousState, formData) shape
// useActionState requires, so it's partially applied via .bind() — the
// standard way to pass extra arguments to a Server Action used this way.
//
// Restyled for Stage 5 (supplier listings UI migration) using the
// approved wireframe's listing-edit screen as visual reference, field
// order matched to CreateListingForm for consistency. One addition
// beyond the pre-migration form, reusing existing, unmodified
// components/actions rather than adding new ones: the same lifecycle
// actions (Publish/Archive/Restore) the list page already offers, shown
// here too under the same status conditions — the wireframe's edit
// screen implies managing a listing's lifecycle from its own detail
// view, and every one of these already exists as a component/action;
// none is new. updateListing's own logic — including the auto
// Published<->OutOfStock sync on available_quantity — is untouched.
//
// Refinement 4 (2026-08-28): the "Manage photos" link that used to sit
// here (pointing to the separate /media route) is gone — the same
// upload/preview/cover/delete UI now renders directly on the Edit
// Listing page itself (see that page's own ListingMediaManager usage),
// so managing images is part of this same screen instead of a
// disconnected second workflow.
//
// Refinement 5 (2026-08-28): the standalone /media route itself has now
// been removed entirely (it had become fully redundant, and nothing
// else referenced it) — Edit is the only place a supplier manages a
// listing's images.
export function EditListingForm({ listing }: EditListingFormProps) {
  const updateListingForThisListing = updateListing.bind(null, listing.id)

  const [state, formAction] = useActionState<CreateListingResult | null, FormData>(
    updateListingForThisListing,
    null
  )

  return (
    <div className="flex flex-col gap-4">
      <Card className="py-5">
        <CardContent>
          <form action={formAction} className="flex flex-col gap-4">
            <Field label="Title" htmlFor="title" required>
              <Input id="title" name="title" type="text" defaultValue={listing.title} required />
            </Field>

            <div className="grid grid-cols-1 gap-3 content:grid-cols-2">
              <Field label="Brand" htmlFor="brand" required>
                <Input id="brand" name="brand" type="text" defaultValue={listing.brand} required />
              </Field>

              <Field label="Category" htmlFor="category" required>
                <select
                  id="category"
                  name="category"
                  required
                  defaultValue={listing.category}
                  className={NATIVE_FIELD_CLASS}
                >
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
                  defaultValue={listing.pieces_per_bale}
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
                  defaultValue={listing.available_quantity}
                  required
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 content:grid-cols-2">
              <Field label="Price per bale (£)" htmlFor="price" required>
                <Input
                  id="price"
                  name="price"
                  type="number"
                  min={0}
                  step={0.01}
                  defaultValue={listing.price}
                  required
                />
              </Field>

              <Field label="Declared grade" htmlFor="declared_grade" required>
                <select
                  id="declared_grade"
                  name="declared_grade"
                  required
                  defaultValue={listing.declared_grade}
                  className={NATIVE_FIELD_CLASS}
                >
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                </select>
              </Field>
            </div>

            <Field label="Description" htmlFor="description">
              <textarea
                id="description"
                name="description"
                rows={4}
                defaultValue={listing.description ?? ''}
                className={`${NATIVE_FIELD_CLASS} min-h-20 resize-y py-2`}
              />
            </Field>

            {listing.status === 'OutOfStock' && (
              <p className="bg-warning-muted text-warning rounded-lg px-3 py-2 text-xs leading-relaxed">
                Quantity is 0. This listing is currently shown as Out of Stock on the
                marketplace. Raising it above 0 and saving automatically republishes it.
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit">Save Changes</Button>
              <Link
                href="/supplier/listings"
                className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline"
              >
                Back to My Listings
              </Link>
            </div>
          </form>
        </CardContent>
      </Card>

      {state?.success === false && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}

      {(listing.status === 'Draft' ||
        listing.status === 'Published' ||
        listing.status === 'Archived') && (
        <Card className="py-4">
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">Listing lifecycle</p>
              <p className="text-muted-foreground text-xs">
                {listing.status === 'Archived'
                  ? 'This listing is archived and not visible on the marketplace.'
                  : 'Manage this listing’s visibility on the marketplace.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {listing.status === 'Draft' && (
                <PublishListingButton listingId={listing.id} variant="default" size="default" />
              )}
              {(listing.status === 'Draft' || listing.status === 'Published') && (
                <ArchiveListingButton listingId={listing.id} variant="destructive" size="default" />
              )}
              {listing.status === 'Archived' && (
                <RestoreListingButton listingId={listing.id} variant="default" size="default" />
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
