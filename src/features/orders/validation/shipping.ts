import { z } from 'zod'
import { COUNTRY_CODES } from '@/data/countries'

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
  // Permissive on purpose — resellers are international, so this isn't
  // validating against any single country's phone format. Requires
  // something that's at least shaped like a phone number (digits, with
  // optional +, spaces, hyphens, parentheses) rather than validating a
  // specific national format.
  phone: z
    .string()
    .trim()
    .min(1, 'Phone number is required.')
    .max(50)
    .regex(/^[+]?[\d\s().-]{6,50}$/, 'Enter a valid phone number.'),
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

export type ShippingSchemaInput = z.infer<typeof shippingSchema>