import type { NextConfig } from "next";
import { OLD_URLS } from "./src/lib/old-urls";

const nextConfig: NextConfig = {
  // Self-contained server bundle (.next/standalone) for running under systemd on the home server.
  output: "standalone",
  poweredByHeader: false,
  // The review frame (/site/<token>/...) mirrors a client's site, where /services/ and /services
  // are different addresses: relative links on the page depend on the slash. Leave it alone.
  skipTrailingSlashRedirect: true,
  // Temporary (307) on purpose: browsers keep a permanent redirect for good, even after a rollback.
  redirects: async () => OLD_URLS.map((u) => ({ source: u.from, destination: u.to, permanent: false })),
  experimental: {
    // File uploads go through server actions; keep in step with MAX_UPLOAD_BYTES (25 MB).
    serverActions: { bodySizeLimit: "26mb" },
  },
};

export default nextConfig;
