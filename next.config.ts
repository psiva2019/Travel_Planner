import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  allowedDevOrigins: ["192.168.31.73"],
  images: {
    unoptimized: true,
  },
  serverExternalPackages: [
    "@next/safe-image-optimization",
    "@next/safe-image-optimization-freebsd-wasm",
    "@next/safe-image-optimization-webcontainers-wasm",
    "@next/safe-image-optimization-wasm32",
  ],
  cacheComponents: true,
  partialPrefetching: true,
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
