'use client'

import Link from 'next/link'
import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { updateListing } from '../actions/update-listing'
import { LISTING_CATEGORIES } from '../validation/create-listing'
import type { CreateListingResult, ListingDetail } from '../types'

interface EditListingFormProps {
  listing: ListingDetail
}

// Mirrors CreateListingForm's useActionState architecture. updateListing
// needs the target listingId ahead of the (previousState, formData) shape
// useActionState requires, so it's partially applied via .bind() — the
// standard way to pass extra arguments to a Server Action used this way.
export function EditListingForm({ listing }: EditListingFormProps) {
  const updateListingForThisListing = updateListing.bind(null, listing.id)

  const [state, formAction] = useActionState<CreateListingResult | null, FormData>(
    updateListingForThisListing,
    null
  )

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Label htmlFor="title">Title</Label>
          <Input id="title" name="title" type="text" defaultValue={listing.title} required />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="description">Description</Label>
          <textarea
            id="description"
            name="description"
            rows={4}
            defaultValue={listing.description ?? ''}
            className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="brand">Brand</Label>
          <Input id="brand" name="brand" type="text" defaultValue={listing.brand} required />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="category">Category</Label>
          <select
            id="category"
            name="category"
            required
            defaultValue={listing.category}
            className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {LISTING_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="declared_grade">Declared grade</Label>
          <select
            id="declared_grade"
            name="declared_grade"
            required
            defaultValue={listing.declared_grade}
            className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="A">A</option>
            <option value="B">B</option>
          </select>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="pieces_per_bale">Pieces per bale</Label>
          <Input
            id="pieces_per_bale"
            name="pieces_per_bale"
            type="number"
            min={1}
            step={1}
            defaultValue={listing.pieces_per_bale}
            required
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="price">Price per bale</Label>
          <Input
            id="price"
            name="price"
            type="number"
            min={0}
            step={0.01}
            defaultValue={listing.price}
            required
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="available_quantity">Available bales</Label>
          <Input
            id="available_quantity"
            name="available_quantity"
            type="number"
            min={0}
            step={1}
            defaultValue={listing.available_quantity}
            required
          />
        </div>

        <div className="flex items-center gap-3">
          <Button type="submit">Save Changes</Button>
          <Link
            href="/supplier/listings"
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Back to My Listings
          </Link>
        </div>
      </form>

      {state?.success === false && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </div>
  )
}