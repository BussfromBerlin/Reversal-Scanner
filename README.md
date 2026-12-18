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

Educational screening tool, not investment advice.

## Pulse + Champion BUY blink (display only)

Ticker cards can show a **rising-edge** green flash when **Champion** and **Pulse** both flip to **BUY** on the latest session (not both BUY the prior day), and a **+26w** secondary marker on the session **26 calendar weeks** after such an entry.

- **Scan log TRIX** stays daily **TRIX(3)/TRIX(5)** on ln(close) (`src/lib/trix.ts`) — reversal context only.
- **Pulse/Champion BUY** for the blink uses Dash1/Stocks stacks on the same Yahoo daily series (weekly bars resampled Mon-start weeks): Champion weekly 2/5/7 + daily 3/6/16 on ln(H/L/C), scored entry ≥3.0 with Tx off; Pulse weekly 2/4/6 + daily 2/5/12 with CMF≥0 and softScore≥18.
- CSS: `row-pulse-champion-buy` (rising edge), `pulse-champion-buy-26w` / `pulse-champion-26w-badge` (+26 weeks). Does not change reversal scan rules or trading gates.