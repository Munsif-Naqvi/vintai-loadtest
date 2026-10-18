"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/ui/field"
import { RatingInput } from "./rating-input"
import { submitOrderReviews } from "../actions/submit-order-reviews"
import { REVIEW_TEXT_MAX_LENGTH } from "../validation/submit-order-reviews"
import type { SubmitOrderReviewsResult } from "../types"

const TEXTAREA_CLASS =
  "w-full min-w-0 min-h-20 resize-y rounded-lg border border-input bg-transparent px-2.5 py-2 text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"

interface OrderReviewFormProps {
  orderId: string
}

// One form per purchase: a required rating each for the listing and the
// supplier, and an optional text for either, neither or both. The button
// is disabled while saving; a repeat submission is answered by the server
// as already reviewed, never stored twice.
export function OrderReviewForm({ orderId }: OrderReviewFormProps) {
  const [state, formAction, isPending] = useActionState<SubmitOrderReviewsResult | null, FormData>(
    submitOrderReviews.bind(null, orderId),
    null
  )

  if (state?.success) {
    return (
      <p role="status" className="text-success text-sm font-semibold">
        {state.outcome === "submitted" ? "Thanks — your review has been posted." : "You’ve already reviewed this purchase."}
      </p>
    )
  }

  const fieldErrors = state?.success === false ? state.fieldErrors ?? {} : {}

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <RatingInput name="listing_rating" legend="Rate the listing" error={fieldErrors.listing_rating} disabled={isPending} />
        <Field
          label="Listing review (optional)"
          htmlFor={`${orderId}-listing-text`}
          hint="How did the bale compare with its description?"
          error={fieldErrors.listing_text}
        >
          <textarea
            id={`${orderId}-listing-text`}
            name="listing_text"
            rows={3}
            maxLength={REVIEW_TEXT_MAX_LENGTH}
            disabled={isPending}
            className={TEXTAREA_CLASS}
          />
        </Field>
      </div>

      <div className="flex flex-col gap-3">
        <RatingInput name="supplier_rating" legend="Rate the supplier" error={fieldErrors.supplier_rating} disabled={isPending} />
        <Field
          label="Supplier review (optional)"
          htmlFor={`${orderId}-supplier-text`}
          hint="Communication, packing, dispatch."
          error={fieldErrors.supplier_text}
        >
          <textarea
            id={`${orderId}-supplier-text`}
            name="supplier_text"
            rows={3}
            maxLength={REVIEW_TEXT_MAX_LENGTH}
            disabled={isPending}
            className={TEXTAREA_CLASS}
          />
        </Field>
      </div>

      {state?.success === false && !state.fieldErrors && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}

      <p className="text-muted-foreground text-xs">
        Reviews are public and can&apos;t be edited after posting. Your name isn&apos;t shown, only its first letter.
      </p>

      <Button type="submit" disabled={isPending} className="self-start">
        {isPending ? "Posting…" : "Post review"}
      </Button>
    </form>
  )
}
