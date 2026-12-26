import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev logs can contain signed URLs, OAuth codes and server action parameters.
  logging: false,
  allowedDevOrigins: [
    "*.trycloudflare.com",
    "*.e2b.app",
    "*.agent37.app",
    "*.on.boat.dev",
  ],
  typescript: { ignoreBuildErrors: true },
  experimental: {
    serverActions: {
      allowedOrigins: [
        "*.trycloudflare.com",
        "*.e2b.app",
        "*.agent37.app",
        "*.on.boat.dev",
      ],
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
