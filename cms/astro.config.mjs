// @ts-check
// The AptaCloud admin: a small Astro server app (separate from the four static region
// builds). `npm start` mounts its handler next to the static site (tools/serve-dist.mjs),
// so /admin, /api/v1 and /media are served by this app and everything else by dist/.
import { defineConfig } from "astro/config";
import node from "@astrojs/node";

export default defineConfig({
  output: "server",
  adapter: node({ mode: "middleware" }),
  /* Admin auth uses its own cookie + Postgres, not Astro's filesystem session store. */
  session: false,
  trailingSlash: "ignore",
  /* The public site owns /_astro/; the admin's hashed assets live under /_cms/. */
  build: { assets: "_cms" },
  /* Cross-site protection lives in src/middleware.ts (the API must accept key-authenticated calls). */
  security: { checkOrigin: false },
  /* `npm run dev:cms` has no public/ of its own; borrow the site's (fonts, logo, flags). The production build does not copy it. */
  publicDir: process.argv.includes("dev") ? "../public" : "./public",
  devToolbar: { enabled: false },
  vite: {
    ssr: { external: ["pg", "pg-native", "@aws-sdk/client-s3"] },
    optimizeDeps: { include: ["quill", "cropperjs"] },
    server: { watch: { ignored: ["**/.data/**", "**/.astro/**", "**/node_modules/**"] } },
  },
});
