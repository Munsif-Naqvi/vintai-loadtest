import { z } from 'zod'

// Matches OrderShippingSnapshot's columns. Length caps are generous,
// deliberate ceilings against abuse (e.g. a multi-megabyte "address")
// rather than an attempt to model real-world postal formats precisely —
// this project has no shipping/courier integration to validate against.
export const shippingSchema = z.object({
  recipientName: z.string().trim().min(1, 'Recipient name is required.').max(200),
  phone: z.string().trim().min(1, 'Phone number is required.').max(50),
  address: z.string().trim().min(1, 'Address is required.').max(500),
  city: z.string().trim().min(1, 'City is required.').max(200),
  // Nullable — not every country uses a state/province or postal code.
  state: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null)),
  postalCode: z
    .string()
    .trim()
    .max(50)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null)),
  country: z.string().trim().min(1, 'Country is required.').max(100),
})

export type ShippingSchemaInput = z.infer<typeof shippingSchema>