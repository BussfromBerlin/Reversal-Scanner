// Unit checks for TRIX helper. Run: node --experimental-strip-types test/trix.ts
import { commentTrix, ema, latestTrix, trix } from "../src/lib/trix.ts";

const closes = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 5) * 2 + i * 0.05);
const t3 = trix(closes, 3);
const t5 = trix(closes, 5);
const last = t3.length - 1;
if (!Number.isFinite(t3[last])) throw new Error("TRIX(3) should be finite after 60 bars");
if (!Number.isFinite(t5[last])) throw new Error("TRIX(5) should be finite after 60 bars");

const emaOut = ema([1, 2, 3, 4, 5], 3);
if (!Number.isFinite(emaOut[2])) throw new Error("EMA should seed at index period-1");

const { trix3, trix5, trix3Prev } = latestTrix(closes);
const c = commentTrix(trix3, trix3Prev, trix5);
if (!c.includes("TRIX3") || !c.includes("TRIX5")) throw new Error("comment should mention TRIX values");

// AVGO-style bullish watch rule
const bull = commentTrix(-0.02, -0.025, -0.03);
if (!bull.includes("Bullish watch")) throw new Error(`expected bullish watch, got: ${bull}`);

console.log("trix: ok —", c.slice(0, 80) + "…");