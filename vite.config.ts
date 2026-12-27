import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

const pagesBase = process.env.PAGES_BASE || "/"

export default defineConfig({
  base: pagesBase,
  plugins: [react()],
  optimizeDeps: {
    exclude: ["@oqs/liboqs-js"],
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
})
