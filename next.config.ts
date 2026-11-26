import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  turbopack: {
    root: process.cwd(),
  },
  // FlutterZip runs this as its own tool, not as a public product site: the marketing pages go to sign in.
  async redirects() {
    return [
      "/",
      "/manychat-alternative",
      "/comment-link-automation",
      "/instagram-comment-to-dm-templates",
      "/instagram-dm-automation-agencies",
      "/templates",
      "/templates/:slug",
      "/sponsors",
      "/contributors",
      "/brand",
    ].map((source) => ({ source, destination: "/login", permanent: false }));
  },
};

export default nextConfig;
