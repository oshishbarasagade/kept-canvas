import type { NextConfig } from "next";

// Static export: the finished app is plain files with no server behind it.
const config: NextConfig = {
  output: "export",
  reactStrictMode: true,
  devIndicators: false,
};

export default config;
