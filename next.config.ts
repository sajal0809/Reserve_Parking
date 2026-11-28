import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Embedded Postgres (local dev) ships WASM files; keep it out of the bundler.
  serverExternalPackages: ["@electric-sql/pglite"],
  // The landing page is a static page built with Taste Skill (public/index.html + public/assets);
  // "/" serves it, and every other route is the app.
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/index.html" }], afterFiles: [], fallback: [] };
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
