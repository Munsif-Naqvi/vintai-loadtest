import { z } from 'zod'
import { COUNTRY_CODES } from '@/data/countries'
import {
  isPhoneValidForCountry,
  normalizePhoneToE164,
  getPhoneValidationErrorMessage,
} from '@/data/phone'

// Matches OrderShippingSnapshot. Length caps are abuse limits, not
// postal-format rules. Only state/region and address line 2 are optional.
export const shippingSchema = z.object({
  recipientName: z.string().trim().min(1, 'Recipient name is required.').max(200),
  // Only "required" here; the country-aware check is in .transform() below.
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
  // Not every country has a county/region/state.
  state: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null)),
  postalCode: z.string().trim().min(1, 'Postcode/postal code is required.').max(50),
  // Must be a known ISO code from the dropdown list.
  country: z
    .string()
    .trim()
    .refine((value) => COUNTRY_CODES.has(value), 'Select a valid country.'),
})
  // Needs both phone and country, so it runs after field validation
  // (country is guaranteed valid here). Replaces phone with its E.164
  // form, so everything downstream gets the normalized value.
  .transform((data, ctx) => {
    if (!isPhoneValidForCountry(data.phone, data.country)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: getPhoneValidationErrorMessage(data.country, data.phone),
      })
      return z.NEVER
    }

    const normalizedPhone = normalizePhoneToE164(data.phone, data.country)

    if (!normalizedPhone) {
      // Shouldn't happen after the validity check, but never fall back to
      // storing the raw, un-normalized number.
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: getPhoneValidationErrorMessage(data.country, data.phone),
      })
      return z.NEVER
    }

    return { ...data, phone: normalizedPhone }
  })

export type ShippingSchemaInput = z.infer<typeof shippingSchema>