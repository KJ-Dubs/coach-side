import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests exercise the original server handlers with mocked authentication
// and processor calls, not TanStack's generated HTTP transport wrappers.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: { maxWorkers: 2 },
});