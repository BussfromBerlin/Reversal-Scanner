# Reversal Scanner

Daily RSI(14) + Nison candlestick reversal scanner dashboard. It shows candlestick and RSI charts with pattern markers, an alerts panel, a per-ticker scan log and notes. Data is daily OHLC from Yahoo Finance.

## Run locally (macOS, Linux)

Requirements: Node.js 20.9 or newer (Node 22 LTS recommended) with npm, and internet access to `query1.finance.yahoo.com`. Works on both Apple Silicon and Intel Macs.

```bash
npm install
npm run dev
```

Open http://127.0.0.1:3000. The first page load fetches a year of data and runs the first scan (a few seconds).

- Data (tickers, scan log, notes) is kept in an embedded Postgres (PGlite) under `.data/pglite/`. Delete that folder to start fresh. Set `PGLITE_DIR=memory` for a throwaway session, or `DATABASE_URL` to use a real Postgres instead.
- Daily scan: due at 16:15 ET on weekdays. It runs on the first page load after that time, and an open tab reloads itself just after 16:15 ET. Nothing runs while the app is stopped. "Refresh now" rescans on demand, at most once a minute. Every scan (initial, scheduled, manual, add-ticker, and catch-up for symbols missing cached OHLC) runs the same Nison + RSI rules across the **full watchlist** in the database—defaults plus every ticker you add—not only SPY, QQQ, and GLD.
- Port in use? `npm run dev -- -p 3001`.
- Production-style run: `npm run build && npm start`.

## Scanner

`src/lib/scanner.ts` is a line-for-line port of `nison_scanner.py`. To verify parity against the Python original (needs `pip install yfinance pandas`):

```bash
node --experimental-strip-types test/parity.ts /tmp/parity
python3 test/parity.py /tmp/parity path/to/nison_scanner.py
```

## TRIX vs TRIX Dash1 (display only)

The per-ticker scan log shows **daily TRIX3 vs TRIX5** on ln(close). That is separate from **TRIX Dash1**, which uses weekly TRIX on the Champion stack (2/5/7).

On Dash1, **TRIX2 ≤p10** (weekly TRIX2 at or below the ticker’s 10th percentile) is **display-only** reversal context. It does not trigger buys in this scanner and is not a Champion buy gate.

**TradingView** TRIX is not on the same numeric scale as Dash1 (often about 100× on the same name, e.g. MU).

When **Pulse** and **Champion** are both BUY on Dash1, use that as a **higher-conviction watch** only—still display context, not a signal from this app.

Educational screening tool, not investment advice.