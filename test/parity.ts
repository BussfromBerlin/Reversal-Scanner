// Parity check: run with `node --experimental-strip-types test/parity.ts <outDir>`, then
// `python3 test/parity.py <outDir> <path/to/nison_scanner.py>` to compare against the original.
import { writeFileSync, mkdirSync } from "node:fs";
import { fetchDaily } from "../src/lib/yahoo.ts";
import { scan, snapshot, type Bar } from "../src/lib/scanner.ts";

const out = process.argv[2] ?? "/tmp/parity";
const tickers = ["SPY", "QQQ", "IWM", "SMH", "XLF", "XLE", "XLV", "TLT", "GLD", "IBIT",
  "XLK", "EEM", "AAPL", "MSFT", "NVDA", "TSLA", "SLV", "USO", "HYG", "ARKK"];
mkdirSync(out, { recursive: true });
const data: Record<string, Bar[]> = {};
for (const t of tickers) data[t] = (await fetchDaily(t)).bars;
const lines = ["sym,date,o,h,l,c"];
for (const [s, bars] of Object.entries(data)) for (const b of bars) lines.push(`${s},${b.date},${b.o},${b.h},${b.l},${b.c}`);
writeFileSync(`${out}/ohlc.csv`, lines.join("\n") + "\n");
writeFileSync(`${out}/ts.json`, JSON.stringify({
  signals: scan(data, 250).map(({ direction: _d, ...r }) => r),
  snapshot: Object.entries(data).map(([s, b]) => snapshot(s, b)),
}));
console.log("wrote", out);
