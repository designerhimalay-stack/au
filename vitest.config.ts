import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    /* cms/src uses its own @/cms/* tree (see cms/tsconfig.json); the site uses @/ off ../src. */
    alias: [
      { find: /^@\/cms\//, replacement: fileURLToPath(new URL("./cms/src/cms/", import.meta.url)) },
      { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
    ],
  },
  test: {
    include: ["src/**/*.test.ts", "cms/src/**/*.test.ts"],
  },
});
