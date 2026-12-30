import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dev logs can contain signed URLs, OAuth codes and server action parameters.
  logging: false,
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
