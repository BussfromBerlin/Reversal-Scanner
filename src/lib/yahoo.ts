import type { Bar } from "./scanner";

export type Quote = {
  symbol: string;
  name: string;
  bars: Bar[];
  // Whether the last bar belongs to a regular session that has not closed yet.
  intraday: boolean;
};

const SYMBOL_RE = /^[A-Z0-9][A-Z0-9.\-=^]{0,14}$|^\^[A-Z0-9.\-]{1,14}$/;

export function normalizeSymbol(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim().toUpperCase();
  return SYMBOL_RE.test(s) ? s : null;
}

function exchangeDate(epochSec: number, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(epochSec * 1000));
}

// Same request yfinance makes for history(period="1y", interval="1d", auto_adjust=False):
// raw (unadjusted) daily OHLC, rows with any missing value dropped.
export async function fetchDaily(symbol: string, range = "1y"): Promise<Quote> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d&includePrePost=false&events=div%2Csplits`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; reversal-scanner/1.0)", Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Yahoo returned HTTP ${res.status} for ${symbol}`);
  const json = await res.json();
  const result = json?.chart?.result?.[0];
  if (!result) throw new Error(json?.chart?.error?.description ?? `No data for ${symbol}`);
  const meta = result.meta ?? {};
  const tz: string = meta.exchangeTimezoneName ?? "America/New_York";
  const ts: number[] = result.timestamp ?? [];
  const q = result.indicators?.quote?.[0] ?? {};
  const bars: Bar[] = [];
  for (let k = 0; k < ts.length; k++) {
    const o = q.open?.[k], h = q.high?.[k], l = q.low?.[k], c = q.close?.[k];
    const v = q.volume?.[k];
    if ([o, h, l, c].some((x) => typeof x !== "number" || Number.isNaN(x))) continue;
    const date = exchangeDate(ts[k], tz);
    const row: Bar = {
      date,
      o,
      h,
      l,
      c,
      v: typeof v === "number" && !Number.isNaN(v) ? v : undefined,
    };
    if (bars.length && bars[bars.length - 1].date === date) bars[bars.length - 1] = row;
    else bars.push(row);
  }
  if (bars.length < 20) throw new Error(`Not enough daily history for ${symbol}`);

  const regular = meta.currentTradingPeriod?.regular;
  const now = Date.now() / 1000;
  let intraday = false;
  if (regular && typeof regular.start === "number" && typeof regular.end === "number") {
    const sessionDate = exchangeDate(regular.start, tz);
    intraday = bars[bars.length - 1].date === sessionDate && now >= regular.start && now < regular.end;
  }
  return { symbol, name: meta.longName ?? meta.shortName ?? symbol, bars, intraday };
}
