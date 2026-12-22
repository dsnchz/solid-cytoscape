import path from "node:path";

import solidPlugin from "@solidjs/vite-plugin";
import { defineConfig } from "vite";

// The library's source and the documentation's examples with Solid's development build, whose
// diagnostics the tests read.
export default defineConfig({
  root: import.meta.dirname,
  plugins: [solidPlugin()],
  resolve: {
    alias: { "@dschz/solid-cytoscape": path.resolve(import.meta.dirname, "../src/index.ts") },
  },
  server: { port: 4210, strictPort: true },
});
