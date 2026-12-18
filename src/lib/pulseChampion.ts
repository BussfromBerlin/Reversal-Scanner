/**
 * Display-only Pulse+Champion rising-edge BUY and +26w markers.
 *
 * Signal mapping (Reversal Scanner → Dash1/Stocks):
 * - Scan log TRIX remains daily TRIX(3)/TRIX(5) on ln(close) in `trix.ts` (reversal context only).
 * - Pulse/Champion BUY here uses the same stacks as Stocks/Dash1: Champion weekly 2/5/7 + daily 3/6/16
 *   on ln(H/L/C) with scored entry (Tx off, Σ≥3); Pulse weekly 2/4/6 + daily 2/5/12 on price with
 *   CMF≥0 and softScore≥18. Weekly bars are resampled from the dashboard daily Yahoo series.
 */

import type { Bar } from "./scanner";
import { ema } from "./trix";

const PROD_D = [3, 6, 16] as const;
const PULSE_W = [2, 4, 6] as const;
const PULSE_D = [2, 5, 12] as const;
const SCORED_MIN = 3;
const ADX_MIN = 25;
const SOFT_MIN = 18;

export type PulseChampionBlink = {
  blink: "rising" | "26w" | null;
  rowClass: string | null;
  note: string;
};

type WeekBar = { date: string; close: number; high: number; low: number };

function trixSeries(closes: number[], period: number): number[] {
  const e1 = ema(closes, period);
  const e2 = ema(e1, period);
  const e3 = ema(e2, period);
  return e3.map((v, i) => {
    if (i === 0 || !Number.isFinite(v) || !Number.isFinite(e3[i - 1]) || e3[i - 1] === 0) return NaN;
    return ((v - e3[i - 1]) / e3[i - 1]) * 100;
  });
}

function lightweightCall(fast: number, med: number, slow: number): "BUY" | "SELL" | "WAIT" {
  const hi = Math.max(fast, med, slow);
  if (fast < 0 && med < 0 && slow < 0) return "WAIT";
  if (fast < med && fast < slow && (hi >= 1 || slow > 0)) return "SELL";
  if (fast > med && fast > slow && fast > 0 && med > 0 && slow > 0 && hi < 6) return "BUY";
  return "WAIT";
}

function logOhlc(h: number, l: number, c: number): [number, number, number] | null {
  if (h <= 0 || l <= 0 || c <= 0) return null;
  let lh = Math.log(h);
  let ll = Math.log(l);
  const lc = Math.log(c);
  if (lh < ll) [lh, ll] = [ll, lh];
  if (lh < lc) lh = lc;
  return [lh, ll, lc];
}

function wilderAdx(high: number[], low: number[], close: number[], period = 14): number[] {
  const n = close.length;
  const adx: number[] = new Array(n).fill(NaN);
  const tr: number[] = new Array(n).fill(NaN);
  const pdm: number[] = new Array(n).fill(NaN);
  const mdm: number[] = new Array(n).fill(NaN);
  for (let i = 1; i < n; i++) {
    if (![high[i], low[i], close[i], high[i - 1], low[i - 1], close[i - 1]].every(Number.isFinite)) continue;
    tr[i] = Math.max(high[i] - low[i], Math.abs(high[i] - close[i - 1]), Math.abs(low[i] - close[i - 1]));
    const up = high[i] - high[i - 1];
    const down = low[i - 1] - low[i];
    pdm[i] = up > down && up > 0 ? up : 0;
    mdm[i] = down > up && down > 0 ? down : 0;
  }
  const smooth = (src: number[]) => {
    const out = new Array(n).fill(NaN);
    let sum = 0;
    let count = 0;
    let prev: number | undefined;
    for (let i = 1; i < n; i++) {
      if (!Number.isFinite(src[i])) continue;
      if (prev === undefined) {
        sum += src[i];
        count += 1;
        if (count === period) {
          prev = sum;
          out[i] = prev;
        }
      } else {
        prev = prev - prev / period + src[i];
        out[i] = prev;
      }
    }
    return out;
  };
  const atr = smooth(tr);
  const sp = smooth(pdm);
  const sm = smooth(mdm);
  const dip: number[] = new Array(n).fill(NaN);
  const dim: number[] = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(atr[i]) || atr[i] === 0) continue;
    dip[i] = (100 * sp[i]) / atr[i];
    dim[i] = (100 * sm[i]) / atr[i];
  }
  const dx: number[] = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(dip[i]) || !Number.isFinite(dim[i]) || dip[i] + dim[i] === 0) continue;
    dx[i] = (100 * Math.abs(dip[i] - dim[i])) / (dip[i] + dim[i]);
  }
  const sdx = smooth(dx);
  for (let i = 0; i < n; i++) if (Number.isFinite(sdx[i])) adx[i] = sdx[i];
  return adx;
}

function cmf(high: number[], low: number[], close: number[], volume: number[], period = 20): number[] {
  const n = close.length;
  const mfm: number[] = new Array(n).fill(NaN);
  const mfv: number[] = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const hl = high[i] - low[i];
    if (!Number.isFinite(hl) || hl === 0 || !Number.isFinite(volume[i])) continue;
    mfm[i] = ((close[i] - low[i]) - (high[i] - close[i])) / hl;
    mfv[i] = mfm[i] * volume[i];
  }
  const out = new Array(n).fill(NaN);
  for (let i = period - 1; i < n; i++) {
    let num = 0;
    let den = 0;
    for (let j = i - period + 1; j <= i; j++) {
      if (Number.isFinite(mfv[j])) num += mfv[j];
      if (Number.isFinite(volume[j])) den += volume[j];
    }
    if (den > 0) out[i] = num / den;
  }
  return out;
}

function softScore(adx: number, spread: number | null): number | null {
  if (!Number.isFinite(adx) || spread == null || !Number.isFinite(spread)) return null;
  return 18 + (adx - 25) * 0.4 + spread * 2.5;
}

function scoredSignal(trix2: number, trix5: number, adx: number, lite: "BUY" | "SELL" | "WAIT"): "BUY" | "SELL" | "WAIT" {
  if (Number.isFinite(trix2) && trix2 <= 0) return "SELL";
  let score = 0;
  if (trix2 > trix5) score += 1.5;
  if (adx > ADX_MIN) score += 1.25;
  if (lite === "BUY") score += 0.75;
  return score >= SCORED_MIN ? "BUY" : "WAIT";
}

function pulseSignal(
  wCall: ReturnType<typeof lightweightCall>,
  dCall: ReturnType<typeof lightweightCall>,
  wTrix2: number,
  cmfV: number,
  soft: number | null,
): "BUY" | "SELL" | "WAIT" {
  if (!Number.isFinite(wTrix2)) return "WAIT";
  if (wTrix2 <= 0) return "SELL";
  if (wCall === "BUY" && dCall === "BUY") {
    if (!Number.isFinite(cmfV) || cmfV < 0) return "WAIT";
    if (soft == null || soft < SOFT_MIN) return "WAIT";
    return "BUY";
  }
  return "WAIT";
}

function weekKey(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  const day = d.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

function resampleWeekly(daily: Bar[]): WeekBar[] {
  const buckets = new Map<string, WeekBar>();
  for (const b of daily) {
    const wk = weekKey(b.date);
    buckets.set(wk, { date: wk, close: b.c, high: b.h, low: b.l });
  }
  return [...buckets.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function sessionPlusWeeks(session: string, weeks = 26): string {
  const d = new Date(`${session}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + weeks * 7);
  return d.toISOString().slice(0, 10);
}

/** Compute display-only Pulse+Champion blink for the latest daily bar. */
export function pulseChampionBlinkFromDaily(daily: Bar[]): PulseChampionBlink {
  const empty: PulseChampionBlink = {
    blink: null,
    rowClass: null,
    note:
      "Pulse/Champion BUY uses Dash1 stacks on resampled weekly + full daily Yahoo bars (not scan-log TRIX3/5).",
  };
  if (daily.length < 80) return empty;

  const weekly = resampleWeekly(daily);
  if (weekly.length < 20) return empty;

  const dates = daily.map((b) => b.date);
  const closes = daily.map((b) => b.c);
  const highs = daily.map((b) => b.h);
  const lows = daily.map((b) => b.l);
  const vols = daily.map((b) => b.v ?? 0);

  const logH: number[] = [];
  const logL: number[] = [];
  const logC: number[] = [];
  for (const b of daily) {
    const ln = logOhlc(b.h, b.l, b.c);
    if (!ln) {
      logH.push(NaN);
      logL.push(NaN);
      logC.push(NaN);
    } else {
      logH.push(ln[0]);
      logL.push(ln[1]);
      logC.push(ln[2]);
    }
  }

  const wCloses = weekly.map((w) => w.close);
  const wTrix2 = trixSeries(wCloses, 2);
  const wTrix5 = trixSeries(wCloses, 5);
  const wTrix7 = trixSeries(wCloses, 7);
  const wTrixP = {
    2: trixSeries(wCloses, 2),
    4: trixSeries(wCloses, 4),
    6: trixSeries(wCloses, 6),
  };
  const dChamp = Object.fromEntries(PROD_D.map((p) => [p, trixSeries(logC, p)])) as Record<number, number[]>;
  const dPulse = Object.fromEntries(PULSE_D.map((p) => [p, trixSeries(closes, p)])) as Record<number, number[]>;
  const adx = wilderAdx(highs, lows, logC);
  const cmf20 = cmf(highs, lows, closes, vols);
  const weekStarts = weekly.map((w) => w.date);

  const series: Array<{ date: string; champion: "BUY" | "SELL" | "WAIT"; pulse: "BUY" | "SELL" | "WAIT" }> = [];
  for (let i = 0; i < daily.length; i++) {
    const wi = weekStarts.indexOf(weekKey(dates[i]));
    if (wi < 0) continue;
    const lite = lightweightCall(dChamp[3][i], dChamp[6][i], dChamp[16][i]);
    const champion = scoredSignal(wTrix2[wi], wTrix5[wi], adx[i], lite);
    const wCall = lightweightCall(wTrixP[2][wi], wTrixP[4][wi], wTrixP[6][wi]);
    const dCall = lightweightCall(dPulse[2][i], dPulse[5][i], dPulse[12][i]);
    const spread = Number.isFinite(wTrix2[wi]) && Number.isFinite(wTrix5[wi]) ? wTrix2[wi] - wTrix5[wi] : null;
    const pulse = pulseSignal(wCall, dCall, wTrixP[2][wi], cmf20[i], softScore(adx[i], spread));
    series.push({ date: dates[i], champion, pulse });
  }
  if (!series.length) return empty;

  const session = series[series.length - 1].date;
  const prev = series.length > 1 ? series[series.length - 2] : null;
  const bothToday = series[series.length - 1].champion === "BUY" && series[series.length - 1].pulse === "BUY";
  const prevBoth = prev ? prev.champion === "BUY" && prev.pulse === "BUY" : false;
  const rising = bothToday && !prevBoth;

  const entries: string[] = [];
  let wasBoth = false;
  for (const row of series) {
    const both = row.champion === "BUY" && row.pulse === "BUY";
    if (both && !wasBoth) entries.push(row.date);
    wasBoth = both;
  }
  const is26 =
    !rising && entries.some((ed) => sessionPlusWeeks(ed, 26) === session);

  const blink: PulseChampionBlink["blink"] = rising ? "rising" : is26 ? "26w" : null;
  const classes: string[] = [];
  if (rising) classes.push("row-pulse-champion-buy");
  if (is26) classes.push("pulse-champion-buy-26w");

  return {
    blink,
    rowClass: classes.length ? classes.join(" ") : null,
    note:
      "Pulse+Champion BUY (display): Champion scored ≥3 (weekly 2/5/7, daily 3/6/16 ln, ADX>25; Tx off). " +
      "Pulse coincidence + CMF≥0 + soft≥18 on weekly 2/4/6 / daily 2/5/12. " +
      "Reversal scan log TRIX3/5 ≠ these stacks.",
  };
}