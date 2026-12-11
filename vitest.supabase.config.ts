import { defineConfig } from "vitest/config";

// Tests de la base Supabase (règles RLS, fonctions SQL) sur un Postgres local lancé par
// supabase/tests/setup.ts : `npm run test:db`.
export default defineConfig({
  test: {
    environment: "node",
    include: ["supabase/tests/**/*.test.ts"],
    globalSetup: ["supabase/tests/setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
