'use client'

import { useRouter } from 'next/navigation'
import { useActionState, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Card, CardContent } from '@/components/ui/card'
import { createListing } from '../actions/create-listing'
import { getListingMediaWithUrls } from '../actions/get-listing-media-with-urls'
import { ListingMediaManager } from './listing-media-manager'
import { LISTING_CATEGORIES } from '../validation/create-listing'
import type { CreateListingResult, ListingMedia } from '../types'

// No Select primitive yet, so native fields copy Input's styling.
const NATIVE_FIELD_CLASS =
  'w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-sm'

// Two parts on one page:
// 1. Details. "Save as draft" and "Publish" submit the same form, and
//    createListing creates the listing with that final status.
// 2. Photos, once the listing exists (storage paths are keyed by
//    listing_id). ListingMediaManager's onMutated refetches media via
//    getListingMediaWithUrls, since there's no route revalidation here.
// "Done" redirects to the Listings page.
export function CreateListingForm() {
  const router = useRouter()
  const [state, formAction, isPending] = useActionState<CreateListingResult | null, FormData>(
    createListing,
    null
  )
  const [media, setMedia] = useState<{ item: ListingMedia; publicUrl: string }[]>([])
  const [isRefreshingMedia, startMediaRefresh] = useTransition()
  // Cosmetic: only the clicked button shows "Saving…"/"Publishing…".
  const [clickedStatus, setClickedStatus] = useState<'Draft' | 'Published' | null>(null)

  const createdListingId = state?.success === true ? state.listingId : undefined
  const createdStatus = state?.success === true ? state.status : undefined

  function refreshMedia() {
    if (!createdListingId) {
      return
    }
    startMediaRefresh(async () => {
      setMedia(await getListingMediaWithUrls(createdListingId))
    })
  }

  if (createdListingId) {
    return (
      <div className="flex flex-col gap-4">
        <Card className="py-4">
          <CardContent>
            <p role="status" className="text-success text-sm font-medium">
              {createdStatus === 'Published'
                ? 'Listing published.'
                : 'Listing created as a draft.'}
            </p>
          </CardContent>
        </Card>

        <Card className="py-5">
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <h2 className="text-sm font-semibold">Photos</h2>
              <p className="text-muted-foreground text-xs">
                Add up to 3 images. The first one becomes the cover shown on the marketplace.
                Use &quot;Set as cover&quot; on any image to change it.
              </p>
            </div>
            <ListingMediaManager listingId={createdListingId} media={media} onMutated={refreshMedia} />
          </CardContent>
        </Card>

        <Button
          type="button"
          onClick={() => router.push('/supplier/listings')}
          disabled={isRefreshingMedia}
          className="w-fit"
        >
          Done, go to Listings
        </Button>
      </div>
    )
  }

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
                  <option value="C">C</option>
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

            {/* The clicked button's name/value tells createListing the status. */}
            <div className="flex gap-3">
              <Button
                type="submit"
                name="status"
                value="Draft"
                variant="outline"
                className="flex-1"
                disabled={isPending}
                onClick={() => setClickedStatus('Draft')}
              >
                {isPending && clickedStatus === 'Draft' ? 'Saving…' : 'Save as Draft'}
              </Button>
              <Button
                type="submit"
                name="status"
                value="Published"
                className="flex-1"
                disabled={isPending}
                onClick={() => setClickedStatus('Published')}
              >
                {isPending && clickedStatus === 'Published' ? 'Publishing…' : 'Publish'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {state?.success === false && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
    </div>
  )
}
