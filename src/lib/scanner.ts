// Faithful TypeScript port of nison_scanner.py (VisserLabs RSI + Candlestick
// Reversal Scanner). Thresholds, pattern rules, tiers, status logic and
// rounding mirror the Python source; keep the two in sync.

export const RSI_LEN = 14;
export const RSI_LOW = 35;
export const RSI_HIGH = 65;
export const RSI_LOOKBACK = 3;
export const TREND_LEN = 5;
export const LONG_BODY_MULT = 1.0;
export const DOJI_PCT = 0.1;
export const TWEEZER_TOL = 0.0015;

export const TIER: Record<string, number> = {
  "Bullish Engulfing": 3, "Bearish Engulfing": 3,
  "Morning Star": 3, "Morning Doji Star": 3, "Evening Star": 3, "Evening Doji Star": 3,
  "Piercing Line": 2, "Dark Cloud Cover": 2,
  "Hammer": 2, "Shooting Star": 2,
  "Bullish Harami Cross": 2, "Bearish Harami Cross": 2,
  "Tweezer Bottom": 1, "Tweezer Top": 1,
  "Bullish Harami": 1, "Bearish Harami": 1,
  "Inverted Hammer": 1, "Hanging Man": 1,
  "Dragonfly Doji": 1, "Gravestone Doji": 1,
};

export const NEEDS_CONFIRMATION = new Set([
  "Hanging Man", "Inverted Hammer", "Bullish Harami", "Bearish Harami",
  "Dragonfly Doji", "Gravestone Doji", "Tweezer Bottom", "Tweezer Top",
]);

const TWO_BAR = new Set([
  "Bullish Engulfing", "Bearish Engulfing", "Piercing Line", "Dark Cloud Cover",
  "Bullish Harami", "Bearish Harami", "Bullish Harami Cross", "Bearish Harami Cross",
  "Tweezer Bottom", "Tweezer Top",
]);

export type Bar = { date: string; o: number; h: number; l: number; c: number; v?: number };
export type Direction = "bull" | "bear";
export type Status = "pending" | "confirmed" | "unconfirmed" | "invalidated";

export type Signal = {
  ticker: string;
  date: string;
  pattern: string;
  direction: Direction;
  signal: string;
  rsi_extreme: number;
  rsi_today: number;
  tier: number;
  needs_confirm: boolean;
  status: Status;
  signal_close: number;
  invalidation: number;
  move_since_pct: number;
};

export type Snapshot = {
  ticker: string;
  last_date: string;
  close: number;
  rsi: number;
  rsi_min_10d: number;
  rsi_max_10d: number;
};

// Python's round(): nearest, ties to even on the exact binary value.
export function pyRound(x: number, nd = 0): number {
  if (!Number.isFinite(x)) return x;
  const s = x.toFixed(nd);
  const m = 10 ** nd;
  const scaled = x * m;
  const floor = Math.floor(scaled);
  if (scaled - floor === 0.5 && floor % 2 === 0) return floor / m;
  return Number(s);
}

// pandas ewm(alpha=1/n, adjust=False, min_periods=n) with Wilder smoothing.
function ewmWilder(x: number[], n: number): number[] {
  const alpha = 1 / n;
  const out = new Array<number>(x.length).fill(NaN);
  let y = NaN;
  let count = 0;
  for (let t = 0; t < x.length; t++) {
    const v = x[t];
    if (!Number.isNaN(v)) {
      y = Number.isNaN(y) ? v : (1 - alpha) * y + alpha * v;
      count++;
    }
    out[t] = count >= n ? y : NaN;
  }
  return out;
}

export function rsi(close: number[], n = RSI_LEN): number[] {
  const up: number[] = [];
  const dn: number[] = [];
  for (let t = 0; t < close.length; t++) {
    const d = t === 0 ? NaN : close[t] - close[t - 1];
    up.push(Number.isNaN(d) ? NaN : Math.max(d, 0));
    dn.push(Number.isNaN(d) ? NaN : -Math.min(d, 0));
  }
  const au = ewmWilder(up, n);
  const ad = ewmWilder(dn, n);
  return au.map((a, t) => 100 - 100 / (1 + a / ad[t]));
}

// pandas Series.min()/max() skip NaN and return NaN when nothing is left.
function nanMin(xs: number[]): number {
  const v = xs.filter((x) => !Number.isNaN(x));
  return v.length ? Math.min(...v) : NaN;
}
function nanMax(xs: number[]): number {
  const v = xs.filter((x) => !Number.isNaN(x));
  return v.length ? Math.max(...v) : NaN;
}

type Ctx = {
  o: number[]; h: number[]; l: number[]; c: number[];
  body: number[]; rng: number[]; upper: number[]; lower: number[];
  avgBody: number[]; white: boolean[]; black: boolean[]; doji: boolean[];
};

function context(d: Bar[]): Ctx {
  const o = d.map((b) => b.o), h = d.map((b) => b.h), l = d.map((b) => b.l), c = d.map((b) => b.c);
  const body = c.map((x, k) => Math.abs(x - o[k]));
  const rng = h.map((x, k) => Math.max(x - l[k], 1e-9));
  const upper = h.map((x, k) => x - Math.max(o[k], c[k]));
  const lower = l.map((x, k) => Math.min(o[k], c[k]) - x);
  const avgBody = body.map((_, k) => {
    if (k < 9) return NaN;
    let s = 0;
    for (let j = k - 9; j <= k; j++) s += body[j];
    return s / 10;
  });
  return {
    o, h, l, c, body, rng, upper, lower, avgBody,
    white: c.map((x, k) => x > o[k]),
    black: c.map((x, k) => x < o[k]),
    doji: body.map((b, k) => b <= DOJI_PCT * rng[k]),
  };
}

export function patternsOn(x: Ctx, i: number): [string, Direction][] {
  const { o, h, l, c, body, rng, upper, lower, avgBody, white, black, doji } = x;
  const long = (k: number) => (k >= 1 && !Number.isNaN(avgBody[k - 1]) ? body[k] >= LONG_BODY_MULT * avgBody[k - 1] : false);
  const small = (k: number) => (k >= 1 && !Number.isNaN(avgBody[k - 1]) ? body[k] <= 0.5 * avgBody[k - 1] : false);
  const downtrend = (k: number) => k - TREND_LEN >= 0 && c[k] < c[k - TREND_LEN];
  const uptrend = (k: number) => k - TREND_LEN >= 0 && c[k] > c[k - TREND_LEN];

  const found: [string, Direction][] = [];
  const p = i - 1, q = i - 2;

  // ---- single-candle ----
  const hammerShape = lower[i] >= 2 * body[i] && upper[i] <= 0.3 * Math.max(body[i], 0.1 * rng[i]) && !doji[i];
  const starShape = upper[i] >= 2 * body[i] && lower[i] <= 0.3 * Math.max(body[i], 0.1 * rng[i]) && !doji[i];
  if (hammerShape && downtrend(p)) found.push(["Hammer", "bull"]);
  if (hammerShape && uptrend(p)) found.push(["Hanging Man", "bear"]);
  if (starShape && uptrend(p)) found.push(["Shooting Star", "bear"]);
  if (starShape && downtrend(p)) found.push(["Inverted Hammer", "bull"]);
  if (doji[i] && lower[i] >= 0.6 * rng[i] && downtrend(p)) found.push(["Dragonfly Doji", "bull"]);
  if (doji[i] && upper[i] >= 0.6 * rng[i] && uptrend(p)) found.push(["Gravestone Doji", "bear"]);

  // ---- two-candle ----
  if (p >= 0) {
    if (black[p] && white[i] && o[i] <= c[p] && c[i] >= o[p] && body[i] > body[p] && downtrend(q))
      found.push(["Bullish Engulfing", "bull"]);
    if (white[p] && black[i] && o[i] >= c[p] && c[i] <= o[p] && body[i] > body[p] && uptrend(q))
      found.push(["Bearish Engulfing", "bear"]);
    const midP = (o[p] + c[p]) / 2;
    if (black[p] && long(p) && white[i] && o[i] < c[p] && midP < c[i] && c[i] < o[p] && downtrend(q))
      found.push(["Piercing Line", "bull"]);
    if (white[p] && long(p) && black[i] && o[i] > c[p] && o[p] < c[i] && c[i] < midP && uptrend(q))
      found.push(["Dark Cloud Cover", "bear"]);
    const inside = Math.max(o[i], c[i]) <= Math.max(o[p], c[p]) && Math.min(o[i], c[i]) >= Math.min(o[p], c[p]);
    if (black[p] && long(p) && inside && downtrend(q))
      found.push([doji[i] ? "Bullish Harami Cross" : "Bullish Harami", "bull"]);
    if (white[p] && long(p) && inside && uptrend(q))
      found.push([doji[i] ? "Bearish Harami Cross" : "Bearish Harami", "bear"]);
    if (Math.abs(l[i] - l[p]) <= TWEEZER_TOL * l[p] && downtrend(q) && white[i]) found.push(["Tweezer Bottom", "bull"]);
    if (Math.abs(h[i] - h[p]) <= TWEEZER_TOL * h[p] && uptrend(q) && black[i]) found.push(["Tweezer Top", "bear"]);
  }

  // ---- three-candle ----
  if (q >= 0) {
    const midQ = (o[q] + c[q]) / 2;
    const starLow = Math.max(o[p], c[p]) <= c[q];
    const starHigh = Math.min(o[p], c[p]) >= c[q];
    if (black[q] && long(q) && (small(p) || doji[p]) && starLow && white[i] && c[i] > midQ && downtrend(q - 1))
      found.push([doji[p] ? "Morning Doji Star" : "Morning Star", "bull"]);
    if (white[q] && long(q) && (small(p) || doji[p]) && starHigh && black[i] && c[i] < midQ && uptrend(q - 1))
      found.push([doji[p] ? "Evening Doji Star" : "Evening Star", "bear"]);
  }
  return found;
}

function patternSpan(name: string): number {
  if (name.includes("Star") && (name.includes("Morning") || name.includes("Evening"))) return 3;
  return TWO_BAR.has(name) ? 2 : 1;
}

export function scanTicker(sym: string, d: Bar[], days = 10): Signal[] {
  const rows: Signal[] = [];
  const n = d.length;
  if (n === 0) return rows;
  const x = context(d);
  const r = rsi(x.c);
  for (let i = Math.max(TREND_LEN + 3, n - days); i < n; i++) {
    const pats = patternsOn(x, i);
    if (!pats.length) continue;
    const window = r.slice(Math.max(0, i - RSI_LOOKBACK), i + 1);
    for (const [name, direction] of pats) {
      const stretched = direction === "bull" ? nanMin(window) < RSI_LOW : nanMax(window) > RSI_HIGH;
      if (!stretched) continue;
      const span = patternSpan(name);
      const pat = d.slice(i - span + 1, i + 1);
      const stop = direction === "bull" ? Math.min(...pat.map((b) => b.l)) : Math.max(...pat.map((b) => b.h));
      let status: Status;
      if (i + 1 < n) {
        const nxt = x.c[i + 1];
        const ok = direction === "bull" ? nxt > x.c[i] : nxt < x.c[i];
        const after = d.slice(i + 1);
        const broke = direction === "bull"
          ? Math.min(...after.map((b) => b.l)) < stop
          : Math.max(...after.map((b) => b.h)) > stop;
        status = broke ? "invalidated" : ok ? "confirmed" : "unconfirmed";
      } else {
        status = "pending";
      }
      const last = x.c[n - 1];
      const move = (last / x.c[i] - 1) * 100;
      rows.push({
        ticker: sym,
        date: d[i].date,
        pattern: name,
        direction,
        signal: direction === "bull" ? "BULLISH reversal (oversold)" : "BEARISH reversal (overbought)",
        rsi_extreme: pyRound(direction === "bull" ? nanMin(window) : nanMax(window), 1),
        rsi_today: pyRound(r[i], 1),
        tier: TIER[name],
        needs_confirm: NEEDS_CONFIRMATION.has(name),
        status,
        signal_close: pyRound(x.c[i], 2),
        invalidation: pyRound(stop, 2),
        move_since_pct: pyRound(move, 2),
      });
    }
  }
  return rows;
}

export function sortSignals(rows: Signal[]): Signal[] {
  return [...rows].sort((a, b) => (a.date === b.date ? b.tier - a.tier : a.date < b.date ? 1 : -1));
}

export function scan(data: Record<string, Bar[]>, days = 10): Signal[] {
  return sortSignals(Object.entries(data).flatMap(([sym, d]) => scanTicker(sym, d, days)));
}

export function snapshot(sym: string, d: Bar[]): Snapshot {
  const r = rsi(d.map((b) => b.c));
  const last10 = r.slice(-10);
  return {
    ticker: sym,
    last_date: d[d.length - 1].date,
    close: pyRound(d[d.length - 1].c, 2),
    rsi: pyRound(r[r.length - 1], 1),
    rsi_min_10d: pyRound(nanMin(last10), 1),
    rsi_max_10d: pyRound(nanMax(last10), 1),
  };
}
