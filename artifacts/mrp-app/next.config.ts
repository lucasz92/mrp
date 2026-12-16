import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: "/mrp-api/:path*",
        destination: "/api/:path*",
      },
    ];
  },
};

export default nextConfig;
