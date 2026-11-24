import "server-only";
import { readdir, readFile } from "node:fs/promises";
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

async function startLocal(): Promise<PGlite> {
  const db = new PGlite();
  const dir = path.join(process.cwd(), "migrations");
  const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    await db.exec(await readFile(path.join(dir, file), "utf8"));
  }
  return db;
}
