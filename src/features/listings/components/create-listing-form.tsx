'use client'

import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createListing } from '../actions/create-listing'
import { LISTING_CATEGORIES } from '../validation/create-listing'
import type { CreateListingResult } from '../types'

// Connected to the createListing Server Action via useActionState,
// mirroring SignUpForm/SignInForm's architecture. createListing's
// signature already matches (previousState, formData) => Promise<Result>,
// so it's passed directly with no adapter needed.
export function CreateListingForm() {
  const [state, formAction] = useActionState<CreateListingResult | null, FormData>(
    createListing,
    null
  )

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Label htmlFor="title">Title</Label>
          <Input id="title" name="title" type="text" required />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="description">Description</Label>
          <textarea
            id="description"
            name="description"
            rows={4}
            className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="brand">Brand</Label>
          <Input id="brand" name="brand" type="text" required />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="category">Category</Label>
          <select
            id="category"
            name="category"
            required
            defaultValue=""
            className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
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
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="declared_grade">Declared grade</Label>
          <select
            id="declared_grade"
            name="declared_grade"
            required
            defaultValue=""
            className="rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="" disabled>
              Select a grade
            </option>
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
            required
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="price">Price per bale</Label>
          <Input id="price" name="price" type="number" min={0} step={0.01} required />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="available_quantity">Available bales</Label>
          <Input
            id="available_quantity"
            name="available_quantity"
            type="number"
            min={0}
            step={1}
            required
          />
        </div>

        <Button type="submit">Create Listing</Button>
      </form>

      {state?.success === true && (
        <p role="status" className="text-sm text-emerald-600">
          Listing created as a draft.
        </p>
      )}

      {state?.success === false && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
    </div>
  )
}