import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ['avert-widget-geometry.ngrok-free.dev'],
  experimental: {
    serverActions: {
      // Next's default is 1MB, below our 5MB image limit, so larger
      // uploads failed with a framework error before our validation ran.
      // 6MB covers 5MB plus multipart overhead.
      bodySizeLimit: '6mb',
    },
  },
};

export default nextConfig;