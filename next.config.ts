import type { NextConfig } from "next";

// حالت standalone فقط برای اجرای محلی لازم است؛ روی ورسل باید غیرفعال باشد
const isVercel = process.env.VERCEL === "1";

const nextConfig: NextConfig = {
  output: isVercel ? undefined : "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;
