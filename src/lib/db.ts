import "server-only";
import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";

// Kept on globalThis so every route bundle in the process shares one handle.
const g = globalThis as typeof globalThis & { __rsPool?: pg.Pool; __rsLocal?: Promise<PGlite> };

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  if (databaseUrl !== "") {
    g.__rsPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    return (await g.__rsPool.query(text, params)).rows as T[];
  }
  g.__rsLocal ??= startLocal().catch((error: unknown) => {
    g.__rsLocal = undefined;
    throw error;
  });
  return (await (await g.__rsLocal).query<T>(text, params)).rows;
}

// Local runs keep data on disk (PGLITE_DIR, default ./.data/pglite) so tickers,
// scan logs and notes survive restarts; PGLITE_DIR=memory gives a throwaway DB.
async function startLocal(): Promise<PGlite> {
  const dataDir = process.env.PGLITE_DIR?.trim() || path.join(process.cwd(), ".data", "pglite");
  if (dataDir !== "memory") await mkdir(dataDir, { recursive: true });
  const db = dataDir === "memory" ? new PGlite() : new PGlite(dataDir);
  await db.exec(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const done = new Set((await db.query<{ name: string }>("select name from schema_migrations")).rows.map((r) => r.name));
  const dir = path.join(process.cwd(), "migrations");
  const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files.filter((f) => !done.has(f))) {
    const text = await readFile(path.join(dir, file), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(text);
      await tx.query("insert into schema_migrations (name) values ($1)", [file]);
    });
  }
  return db;
}
