'use client'

import { useState } from 'react'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { CURATED_BRANDS } from '../data/curated-brands'
import {
  BRAND_CHOICE_KEEP,
  BRAND_CHOICE_MIXED,
  BRAND_CHOICE_OTHER,
  BRAND_CHOICE_UNBRANDED,
  BRAND_MAX_LENGTH,
  type BrandSelection,
} from '../validation/listing-brand'

interface ListingBrandFieldProps {
  // Native select styling, shared with the form's other selects.
  selectClassName: string
  // Edit form: the listing's starting selection (initialBrandSelection).
  initial?: BrandSelection
  // Edit form: the stored brand, offered as "Keep current" when it isn't
  // exactly one of the choices (a legacy or custom value).
  storedBrand?: string
}

// The listing form's Brand control: curated brands, Mixed, Unbranded /
// unknown, or Other with a text box. Posts brand_choice (+ brand_other),
// which the create/update actions resolve to the stored brand
// (validation/listing-brand.ts). The text box is only rendered, and only
// required, while Other is selected; its text survives switching away and
// back.
export function ListingBrandField({ selectClassName, initial, storedBrand }: ListingBrandFieldProps) {
  const [choice, setChoice] = useState(initial?.choice ?? '')
  const [other, setOther] = useState(initial?.other ?? '')
  const keepLabel =
    storedBrand === undefined
      ? null
      : storedBrand.trim() === ''
        ? 'Keep current (no brand set)'
        : `Keep current: “${storedBrand}”`

  return (
    <div className="flex flex-col gap-3">
      <Field
        label="Brand"
        htmlFor="brand_choice"
        required
        hint="Mixed: several brands in one bale. Unbranded: no label, or the brand isn't known. Other: a brand that isn't listed."
      >
        <select
          id="brand_choice"
          name="brand_choice"
          required
          value={choice}
          onChange={(event) => setChoice(event.target.value)}
          className={selectClassName}
        >
          <option value="" disabled>
            Select a brand
          </option>
          {keepLabel && initial?.choice === BRAND_CHOICE_KEEP && <option value={BRAND_CHOICE_KEEP}>{keepLabel}</option>}
          <optgroup label="Brands">
            {CURATED_BRANDS.map((brand) => (
              <option key={brand.slug} value={brand.slug}>
                {brand.name}
              </option>
            ))}
          </optgroup>
          <optgroup label="Other options">
            <option value={BRAND_CHOICE_MIXED}>Mixed brands</option>
            <option value={BRAND_CHOICE_UNBRANDED}>Unbranded / unknown brand</option>
            <option value={BRAND_CHOICE_OTHER}>Other brand…</option>
          </optgroup>
        </select>
      </Field>

      {choice === BRAND_CHOICE_OTHER && (
        <Field label="Brand name" htmlFor="brand_other" required>
          <Input
            id="brand_other"
            name="brand_other"
            type="text"
            required
            maxLength={BRAND_MAX_LENGTH}
            autoComplete="off"
            placeholder="e.g. Dickies"
            value={other}
            onChange={(event) => setOther(event.target.value)}
          />
        </Field>
      )}
    </div>
  )
}
