import "server-only";
import { sql } from "./db";
import { fetchDaily, type Quote } from "./yahoo";
import { RSI_HIGH, RSI_LOW, rsi, scanTicker, snapshot, sortSignals, type Bar, type Signal } from "./scanner";
import { pulseChampionBlinkFromDaily } from "./pulseChampion";
import { commentTrix, latestTrix } from "./trix";
import { lastSlot, nextSlot } from "./schedule";

export const SCAN_DAYS = 10;
export const MAX_TICKERS = 25;
export const MANUAL_COOLDOWN_MS = 60_000;
export const MAX_LOG_PER_TICKER = 400;
export const MAX_NOTES_PER_TICKER = 500;

export type Alert = Signal & { provisional: boolean };

type CacheRow = { symbol: string; fetched_at: string; intraday: boolean; bars: Bar[] };
type TickerRow = { symbol: string; name: string | null; is_default: boolean };

function describe(
  sym: string,
  q: Quote,
  alerts: Alert[],
): { summary: string; close: number; rsi: number; trix3: number | null; trix5: number | null; trixComment: string } {
  const snap = snapshot(sym, q.bars);
  const closes = q.bars.map((b) => b.c);
  const { trix3, trix5, trix3Prev } = latestTrix(closes);
  const trixComment = commentTrix(trix3, trix3Prev, trix5);
  const zone = snap.rsi < RSI_LOW ? " (oversold)" : snap.rsi > RSI_HIGH ? " (overbought)" : "";
  const rsiText = `RSI ${snap.rsi}${zone}, 10d range ${snap.rsi_min_10d}–${snap.rsi_max_10d}`;
  let summary: string;
  if (alerts.length) {
    const list = alerts
      .map((a) => `${a.pattern} on ${a.date} (tier ${a.tier}, ${a.status}${a.provisional ? ", PROVISIONAL" : ""}, invalidation ${a.invalidation})`)
      .join("; ");
    summary = `${alerts.length} signal${alerts.length > 1 ? "s" : ""} in last ${SCAN_DAYS} sessions: ${list}. ${rsiText}.`;
  } else {
    const nearMiss = snap.rsi_min_10d < RSI_LOW || snap.rsi_max_10d > RSI_HIGH;
    summary = `No signal in last ${SCAN_DAYS} sessions. ${rsiText}.${nearMiss ? " Near miss: RSI in the zone with no qualifying pattern." : ""}`;
  }
  return {
    summary,
    close: snap.close,
    rsi: snap.rsi,
    trix3: Number.isFinite(trix3) ? trix3 : null,
    trix5: Number.isFinite(trix5) ? trix5 : null,
    trixComment,
  };
}

function alertsFor(sym: string, q: { bars: Bar[]; intraday: boolean }, days = SCAN_DAYS): Alert[] {
  const last = q.bars[q.bars.length - 1]?.date;
  return scanTicker(sym, q.bars, days).map((s) => ({ ...s, provisional: q.intraday && s.date === last }));
}

async function scanSymbols(symbols: string[], trigger: string): Promise<{ ok: number; failed: string[] }> {
  const [run] = await sql<{ id: number }>("insert into scan_runs (trigger) values ($1) returning id", [trigger]);
  const failed: string[] = [];
  let ok = 0;
  const queue = [...symbols];
  const worker = async () => {
    for (let sym = queue.shift(); sym; sym = queue.shift()) {
      try {
        const q = await fetchDaily(sym);
        await sql(
          `insert into price_cache (symbol, fetched_at, intraday, bars) values ($1, now(), $2, $3::jsonb)
           on conflict (symbol) do update set fetched_at = now(), intraday = excluded.intraday, bars = excluded.bars`,
          [sym, q.intraday, JSON.stringify(q.bars)],
        );
        await sql("update tickers set name = coalesce(name, $2) where symbol = $1", [sym, q.name]);
        const alerts = alertsFor(sym, q);
        const d = describe(sym, q, alerts);
        await sql(
          `insert into scan_log (run_id, symbol, last_bar_date, close, rsi, provisional, signals, summary, trix3, trix5, trix_comment)
           values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11)`,
          [
            run.id,
            sym,
            q.bars[q.bars.length - 1].date,
            d.close,
            Number.isFinite(d.rsi) ? d.rsi : null,
            q.intraday,
            JSON.stringify(alerts),
            d.summary,
            d.trix3,
            d.trix5,
            d.trixComment,
          ],
        );
        ok++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        failed.push(sym);
        await sql(
          "insert into scan_log (run_id, symbol, summary, error) values ($1, $2, $3, $4)",
          [run.id, sym, "Scan failed: could not load Yahoo Finance data.", msg.slice(0, 300)],
        );
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, symbols.length) }, worker));
  await sql(
    `delete from scan_log where id in (
       select id from (select id, row_number() over (partition by symbol order by run_at desc, id desc) as rn from scan_log) x
       where rn > $1)`,
    [MAX_LOG_PER_TICKER],
  );
  if (failed.length) {
    await sql("update scan_runs set ok = $2, error = $3 where id = $1", [run.id, ok > 0, `Failed: ${failed.join(", ")}`]);
  }
  return { ok, failed };
}

const lock = globalThis as typeof globalThis & { __rsInflight?: Promise<unknown> | null };

function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  if (lock.__rsInflight) return lock.__rsInflight as Promise<T>;
  const p = fn().finally(() => {
    lock.__rsInflight = null;
  });
  lock.__rsInflight = p;
  return p;
}

async function lastRunAt(): Promise<number | null> {
  const [row] = await sql<{ run_at: string | Date | null }>(
    "select max(run_at) as run_at from scan_runs where trigger in ('scheduled', 'manual', 'initial')",
  );
  return row?.run_at ? new Date(row.run_at).getTime() : null;
}

/** Every symbol on the dashboard watchlist (defaults and user-added). */
export async function watchlistSymbols(): Promise<string[]> {
  return (await sql<{ symbol: string }>("select symbol from tickers order by is_default desc, added_at")).map((r) => r.symbol);
}

async function symbolsMissingCache(): Promise<string[]> {
  return (
    await sql<{ symbol: string }>(
      "select t.symbol from tickers t left join price_cache p on p.symbol = t.symbol where p.symbol is null order by t.is_default desc, t.added_at",
    )
  ).map((r) => r.symbol);
}

/** Runs the daily scan when the most recent 16:15 ET weekday slot has no scan after it yet. */
export async function refreshIfDue(): Promise<boolean> {
  const last = await lastRunAt();
  if (last !== null && last >= lastSlot()) return false;
  await exclusive(async () => {
    const again = await lastRunAt();
    if (again !== null && again >= lastSlot()) return;
    await scanSymbols(await watchlistSymbols(), last === null ? "initial" : "scheduled");
  });
  return true;
}

export async function manualRefresh(): Promise<{ ran: boolean; retryInSec?: number }> {
  const last = await lastRunAt();
  if (last !== null && Date.now() - last < MANUAL_COOLDOWN_MS) {
    return { ran: false, retryInSec: Math.ceil((MANUAL_COOLDOWN_MS - (Date.now() - last)) / 1000) };
  }
  await exclusive(async () => scanSymbols(await watchlistSymbols(), "manual"));
  return { ran: true };
}

export async function addTicker(symbol: string): Promise<{ ok: boolean; error?: string }> {
  const existing = await sql<{ symbol: string }>("select symbol from tickers");
  if (existing.some((r) => r.symbol === symbol)) return { ok: false, error: `${symbol} is already on the dashboard.` };
  if (existing.length >= MAX_TICKERS) return { ok: false, error: `Limit of ${MAX_TICKERS} tickers reached.` };
  try {
    await fetchDaily(symbol, "1mo");
  } catch {
    return { ok: false, error: `Yahoo Finance has no daily data for ${symbol}.` };
  }
  await sql("insert into tickers (symbol) values ($1) on conflict (symbol) do nothing", [symbol]);
  await exclusive(async () => scanSymbols([symbol], "added"));
  return { ok: true };
}

export async function removeTicker(symbol: string): Promise<{ ok: boolean; error?: string }> {
  const rows = await sql<{ is_default: boolean }>("delete from tickers where symbol = $1 and not is_default returning is_default", [symbol]);
  if (!rows.length) return { ok: false, error: "Default tickers can't be removed." };
  await sql("delete from price_cache where symbol = $1", [symbol]);
  return { ok: true };
}

export async function addNote(symbol: string, body: string): Promise<{ id?: number; error?: string }> {
  const [{ n }] = await sql<{ n: number }>("select count(*)::int as n from notes where symbol = $1", [symbol]);
  if (n >= MAX_NOTES_PER_TICKER) return { error: `Limit of ${MAX_NOTES_PER_TICKER} notes per ticker reached.` };
  const [row] = await sql<{ id: number }>("insert into notes (symbol, body) values ($1, $2) returning id", [symbol, body]);
  return row;
}

export async function deleteNote(id: number) {
  await sql("delete from notes where id = $1", [id]);
}

export async function tickerExists(symbol: string): Promise<boolean> {
  return (await sql("select 1 from tickers where symbol = $1", [symbol])).length > 0;
}

export async function getState() {
  const missing = await symbolsMissingCache();
  if (missing.length) {
    await exclusive(async () => scanSymbols(missing, "catchup"));
  }
  const tickers = await sql<TickerRow>("select symbol, name, is_default from tickers order by is_default desc, added_at");
  const caches = await sql<CacheRow>("select symbol, fetched_at, intraday, bars from price_cache");
  const logs = await sql<{
    id: number; symbol: string; run_at: string; last_bar_date: string | null; close: number | null; rsi: number | null;
    provisional: boolean; summary: string; trix3: number | null; trix5: number | null; trix_comment: string | null;
    error: string | null; trigger: string;
  }>(
    `select l.id, l.symbol, l.run_at, l.last_bar_date::text as last_bar_date, l.close, l.rsi, l.provisional, l.summary,
            l.trix3, l.trix5, l.trix_comment, l.error, r.trigger
     from scan_log l join scan_runs r on r.id = l.run_id
     where l.id in (select id from (select id, row_number() over (partition by symbol order by run_at desc, id desc) as rn from scan_log) x where rn <= 30)
     order by l.run_at desc, l.id desc`,
  );
  const notes = await sql<{ id: number; symbol: string; body: string; created_at: string }>(
    "select id, symbol, body, created_at from notes order by created_at desc limit 500",
  );
  const [lastRun] = await sql<{ run_at: string; trigger: string; ok: boolean; error: string | null }>(
    "select run_at, trigger, ok, error from scan_runs order by run_at desc, id desc limit 1",
  );
  const cacheBy = new Map(caches.map((c) => [c.symbol, c]));
  const alerts: Alert[] = [];
  const cards = tickers.map((t) => {
    const c = cacheBy.get(t.symbol);
    const bars = c ? (typeof c.bars === "string" ? (JSON.parse(c.bars) as Bar[]) : c.bars) : [];
    const recent = c ? alertsFor(t.symbol, { bars, intraday: c.intraday }) : [];
    alerts.push(...recent);
    const r = bars.length ? rsi(bars.map((b) => b.c)) : [];
    const pc = bars.length ? pulseChampionBlinkFromDaily(bars) : null;
    return {
      symbol: t.symbol,
      name: t.name,
      isDefault: t.is_default,
      fetchedAt: c?.fetched_at ?? null,
      intraday: c?.intraday ?? false,
      bars,
      rsi: r.map((v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null)),
      markers: c ? alertsFor(t.symbol, { bars, intraday: c.intraday }, bars.length) : [],
      snapshot: bars.length ? snapshot(t.symbol, bars) : null,
      log: logs.filter((l) => l.symbol === t.symbol),
      notes: notes.filter((n) => n.symbol === t.symbol),
      pulseChampionBlink: pc?.blink ?? null,
      pulseChampionRowClass: pc?.rowClass ?? null,
      pulseChampionNote: pc?.note,
    };
  });
  return {
    tickers: cards,
    alerts: sortSignals(alerts) as Alert[],
    lastRun: lastRun ?? null,
    nextScheduled: new Date(nextSlot()).toISOString(),
    scanDays: SCAN_DAYS,
    maxTickers: MAX_TICKERS,
  };
}
