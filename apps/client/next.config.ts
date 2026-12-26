import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["192.168.1.150", "studymate.huykaiser.id.vn", "*.trycloudflare.com"],
  devIndicators: false,
  turbopack: {
    root: path.join(__dirname, "../.."),
  },

};

export default nextConfig;
