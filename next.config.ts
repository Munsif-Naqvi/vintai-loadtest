import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ['avert-widget-geometry.ngrok-free.dev'],
  experimental: {
    serverActions: {
      // Next.js's own default Server Action body limit is 1MB — below
      // this project's existing "up to 5MB" image-upload convention
      // (see features/listings/validation/listing-media.ts, and now
      // features/auth/validation/avatar.ts), so any image over 1MB was
      // silently rejected by the framework itself before that
      // validation ever ran, surfacing as an unstyled Next.js runtime
      // error instead of the intended "Image must be smaller than 5MB"
      // message. Raised just enough to cover that existing 5MB limit
      // plus multipart/form-data overhead — not raised further.
      bodySizeLimit: '6mb',
    },
  },
  // any other config options here
};

export default nextConfig;