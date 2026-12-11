import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Render static metadata synchronously in <head> to prevent streaming <div hidden> MetadataTree mismatches.
  htmlLimitedBots: /.*/,
};

export default nextConfig;
