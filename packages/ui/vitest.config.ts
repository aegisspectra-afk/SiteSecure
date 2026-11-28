import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    /* macOS AppleDouble files (._*) copied into the repo are not tests. */
    exclude: [...configDefaults.exclude, "**/._*"],
  },
});
