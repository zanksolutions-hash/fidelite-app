import EmbeddedPostgres from "embedded-postgres";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TestProject } from "vitest/node";

// Postgres 17 jetable (persistent: false, effacé à l'arrêt) : imitation de Supabase
// (supabase-stub.sql) puis toutes les migrations, dans l'ordre.
const PORT = 54329;
let pg: EmbeddedPostgres | undefined;

export async function setup(project: TestProject) {
  const dir = mkdtempSync(path.join(tmpdir(), "zf-pg-"));
  pg = new EmbeddedPostgres({ databaseDir: dir, user: "postgres", password: "postgres", port: PORT, persistent: false, onLog: () => {}, onError: () => {} });
  await pg.initialise();
  await pg.start();
  const c = pg.getPgClient();
  await c.connect();
  const root = path.resolve(import.meta.dirname, "..");
  await c.query(readFileSync(path.join(root, "tests", "supabase-stub.sql"), "utf8"));
  for (const f of readdirSync(path.join(root, "migrations")).filter((f) => f.endsWith(".sql")).sort()) {
    try {
      await c.query(readFileSync(path.join(root, "migrations", f), "utf8"));
    } catch (e) {
      throw new Error(`Migration ${f} : ${(e as Error).message}`);
    }
  }
  await c.end();
  project.provide("pgUrl", `postgresql://postgres:postgres@localhost:${PORT}/postgres`);
}

export async function teardown() {
  await pg?.stop();
}

declare module "vitest" {
  export interface ProvidedContext {
    pgUrl: string;
  }
}
