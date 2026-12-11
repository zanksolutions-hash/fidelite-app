import { defineConfig } from "vitest/config";
import path from "node:path";

// Tests du code partagé (sans base) : `npm test`. Tests de la base : `npm run test:db`.
export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve(import.meta.dirname, "supabase/functions/_shared"),
      "@": path.resolve(import.meta.dirname, "src"),
    },
  },
  test: { environment: "node", include: ["tests/**/*.test.ts"], testTimeout: 30_000 },
});
