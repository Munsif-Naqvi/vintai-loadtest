import { z } from 'zod'
import { COUNTRY_CODES } from '@/data/countries'
import {
  isPhoneValidForCountry,
  normalizePhoneToE164,
  getPhoneValidationErrorMessage,
} from '@/data/phone'

// Matches OrderShippingSnapshot's columns. Length caps are generous,
// deliberate ceilings against abuse rather than an attempt to model
// real-world postal formats precisely.
//
// Revised (2026-08-22, checkout UI milestone) from the earlier version:
// postalCode is now required (was nullable) — this spec is explicit
// about it; only state/region remains optional, since county/region/
// state genuinely doesn't exist as a concept in every country's address
// format, unlike postal codes which are near-universal. addressLine2
// added as a new, genuinely optional field.
export const shippingSchema = z.object({
  recipientName: z.string().trim().min(1, 'Recipient name is required.').max(200),
  // Country-aware validation replaces the old generic regex entirely —
  // see the combined .transform() below, which is where the real check
  // happens (it needs the `country` field too, not just `phone` in
  // isolation). This field-level check stays deliberately minimal: just
  // "something was entered" — an empty phone should say exactly that
  // ("Phone number is required"), not a country-specific message that
  // hasn't been evaluated yet.
  phone: z.string().trim().min(1, 'Phone number is required.').max(50),
  addressLine1: z.string().trim().min(1, 'Address line 1 is required.').max(500),
  addressLine2: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null)),
  city: z.string().trim().min(1, 'City/Town is required.').max(200),
  // Nullable — county/region/state genuinely doesn't exist as a concept
  // in every country's address format.
  state: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null)),
  postalCode: z.string().trim().min(1, 'Postcode/postal code is required.').max(50),
  // Validated against the actual known ISO 3166-1 alpha-2 list, not just
  // "any non-empty string" — the form presents this as a constrained
  // dropdown, so the server should reject anything that isn't genuinely
  // one of those options rather than accepting arbitrary text here.
  country: z
    .string()
    .trim()
    .refine((value) => COUNTRY_CODES.has(value), 'Select a valid country.'),
})
  // Combined validate-and-normalize step: needs both `phone` and
  // `country` together, so it can't live as a per-field check. Runs
  // only after every individual field above has already passed its own
  // validation (Zod short-circuits before this on any earlier failure)
  // — country is therefore guaranteed to be one of COUNTRY_CODES by the
  // time this executes, matching the assumption documented in
  // phone.ts's own comment. On success, this REPLACES the raw phone
  // string with its normalized E.164 form in the returned data — every
  // downstream consumer of parsedShipping.data.phone (the Google
  // geocoding call, the order insert) receives the normalized value
  // automatically, with no separate normalization step needed anywhere
  // else in initiate-purchase.ts.
  .transform((data, ctx) => {
    if (!isPhoneValidForCountry(data.phone, data.country)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: getPhoneValidationErrorMessage(data.country),
      })
      return z.NEVER
    }

    const normalizedPhone = normalizePhoneToE164(data.phone, data.country)

    if (!normalizedPhone) {
      // Should be unreachable given isPhoneValidForCountry already
      // returned true above — both functions parse the same input the
      // same way. Guarded anyway rather than assuming: a null here
      // means normalization genuinely could not produce a value, and
      // silently falling back to the raw (un-normalized) phone string
      // would violate this milestone's explicit "never store a value
      // whose interpretation depends on the UI formatting" requirement.
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: getPhoneValidationErrorMessage(data.country),
      })
      return z.NEVER
    }

    return { ...data, phone: normalizedPhone }
  })

export type ShippingSchemaInput = z.infer<typeof shippingSchema>