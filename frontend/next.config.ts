import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export", // static site for Amplify manual deploy (git builds are unavailable in our free-plan account)
  trailingSlash: true, // emits dispatch/index.html so /dispatch resolves on static hosting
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
