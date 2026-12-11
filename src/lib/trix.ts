// TRIX: triple EMA of ln(close), then 1-bar percent change (standard charting).

function roundTrix(x: number): number {
  if (!Number.isFinite(x)) return x;
  return Number(x.toFixed(4));
}

/** EMA with SMA seed over the first `period` finite values (TA-Lib style). */
export function ema(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  if (period < 1) return out;
  const k = 2 / (period + 1);
  let emaVal: number | undefined;
  const warm: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) {
      out[i] = NaN;
      continue;
    }
    if (emaVal === undefined) {
      warm.push(v);
      if (warm.length < period) continue;
      emaVal = warm.reduce((a, b) => a + b, 0) / period;
      out[i] = emaVal;
      continue;
    }
    emaVal = v * k + emaVal * (1 - k);
    out[i] = emaVal;
  }
  return out;
}

/** Full TRIX series for a given EMA period (3 or 5). */
export function trix(close: number[], period: number): number[] {
  const log = close.map((c) => (c > 0 ? Math.log(c) : NaN));
  const e1 = ema(log, period);
  const e2 = ema(e1, period);
  const e3 = ema(e2, period);
  return e3.map((v, i) => {
    if (i === 0 || !Number.isFinite(v) || !Number.isFinite(e3[i - 1]) || e3[i - 1] === 0) return NaN;
    return ((v - e3[i - 1]) / e3[i - 1]) * 100;
  });
}

export type TrixLatest = {
  trix3: number;
  trix5: number;
  trix3Prev: number;
};

export function latestTrix(close: number[]): TrixLatest {
  const t3 = trix(close, 3);
  const t5 = trix(close, 5);
  const n = close.length;
  const trix3 = n ? t3[n - 1] : NaN;
  const trix5 = n ? t5[n - 1] : NaN;
  const trix3Prev = n > 1 ? t3[n - 2] : NaN;
  return { trix3, trix5, trix3Prev };
}

const FLAT_EPS = 0.0005;

type Slope = "up" | "down" | "flat";

function trix3Slope(now: number, prev: number): Slope {
  if (!Number.isFinite(now) || !Number.isFinite(prev)) return "flat";
  const d = now - prev;
  if (Math.abs(d) < FLAT_EPS) return "flat";
  return d > 0 ? "up" : "down";
}

/** Rule-based scan-log comment (1–2 sentences). */
export function commentTrix(trix3: number, trix3Prev: number, trix5: number): string {
  if (!Number.isFinite(trix3) || !Number.isFinite(trix5)) {
    return "TRIX n/a — need more daily bars for triple-smoothed TRIX(3)/TRIX(5).";
  }
  const f = roundTrix;
  const rel = trix3 > trix5 ? "TRIX3 above TRIX5" : trix3 < trix5 ? "TRIX3 below TRIX5" : "TRIX3 tied with TRIX5";
  const bothNeg = trix3 < 0 && trix5 < 0;
  const bothPos = trix3 > 0 && trix5 > 0;
  const zone = bothNeg ? "both negative" : bothPos ? "both positive" : "mixed zone";
  const slope = trix3Slope(trix3, trix3Prev);
  const slopeLabel = slope === "up" ? "hooking up" : slope === "down" ? "hooking down" : "flat";

  let watch = "";
  if (bothNeg && trix3 > trix5 && slope === "up") {
    watch = " Bullish watch: fast TRIX leads slower TRIX and curls up from sub-zero.";
  } else if (bothPos && trix3 < trix5 && slope === "down") {
    watch = " Bearish watch: fast TRIX lags slower TRIX and curls down from above zero.";
  } else if (bothNeg && trix3 < trix5 && slope === "down") {
    watch = " Weak: fast TRIX under slower TRIX and still falling.";
  } else if (bothPos && trix3 > trix5 && slope === "up") {
    watch = " Strong: fast TRIX leads and still rising.";
  }

  return `TRIX3 ${f(trix3)} vs TRIX5 ${f(trix5)} (${rel}); ${zone}; TRIX3 ${slopeLabel}.${watch}`;
}