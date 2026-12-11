// Verifies the DB watchlist drives scanning (not a fixed SPY/QQQ/GLD subset).
// Run: node --experimental-strip-types test/watchlist.ts
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { scan, type Bar } from "../src/lib/scanner.ts";

const watchlistSql = "select symbol from tickers order by is_default desc, added_at";
const missingCacheSql =
  "select t.symbol from tickers t left join price_cache p on p.symbol = t.symbol where p.symbol is null order by t.is_default desc, t.added_at";

const db = new PGlite();
await db.exec(await readFile(path.join(process.cwd(), "migrations/001_init.sql"), "utf8"));

const base = (await db.query<{ symbol: string }>(watchlistSql)).rows.map((r) => r.symbol);
if (!base.includes("SPY") || !base.includes("QQQ") || !base.includes("GLD")) {
  throw new Error(`expected default tickers in watchlist, got ${base.join(",")}`);
}

const tag = `T${Date.now().toString(36).slice(-6)}`;
await db.query("insert into tickers (symbol) values ($1) on conflict (symbol) do nothing", [tag]);
const withUser = (await db.query<{ symbol: string }>(watchlistSql)).rows.map((r) => r.symbol);
if (!withUser.includes(tag)) throw new Error("user-added ticker missing from watchlist query");

const missing = (await db.query<{ symbol: string }>(missingCacheSql)).rows.map((r) => r.symbol);
if (!missing.includes(tag)) throw new Error("new ticker should be missing price_cache until scanned");

const bars: Bar[] = Array.from({ length: 30 }, (_, i) => ({
  date: `2020-01-${String(i + 1).padStart(2, "0")}`,
  o: 100 - i * 0.1,
  h: 101 - i * 0.1,
  l: 99 - i * 0.1,
  c: 100 - i * 0.1,
}));
scan({ SPY: bars, [tag]: bars }, 10);

await db.query("delete from tickers where symbol = $1", [tag]);
console.log("watchlist: ok — scan queries include user-added tickers");