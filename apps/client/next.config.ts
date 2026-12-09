import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.1.150"],
  devIndicators: false,
  turbopack: {
    root: path.join(__dirname, "../.."),
  },

};

export default nextConfig;
