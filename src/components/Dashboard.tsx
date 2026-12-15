"use client";

import { useCallback, useEffect, useState } from "react";
import { fmtDate, fmtEt, fmtLocal, send } from "./api";
import AlertsPanel from "./AlertsPanel";
import TickerCard from "./TickerCard";
import type { State } from "./types";

export default function Dashboard() {
  const [state, setState] = useState<State | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [symbol, setSymbol] = useState("");
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
      setState(await res.json());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // While the page is open, reload just after the next 16:15 ET slot; the server
  // runs the daily scan on that request if no scan has happened since the slot.
  useEffect(() => {
    if (!state) return;
    const wait = new Date(state.nextScheduled).getTime() - Date.now() + 30_000;
    const t = setTimeout(load, Math.min(Math.max(wait, 30_000), 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [state, load]);

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
      await load();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    await run(() => send("/api/refresh", "POST"));
    setRefreshing(false);
  };

  const addTicker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symbol.trim()) return;
    setAdding(true);
    if (await run(() => send("/api/tickers", "POST", { symbol }))) setSymbol("");
    setAdding(false);
  };

  const intraday = state?.tickers.some((t) => t.intraday);
  const lastBar = state?.tickers.map((t) => t.snapshot?.last_date).filter(Boolean).sort().slice(-1)[0];

  return (
    <main>
      <header className="top">
        <div>
          <h1>Reversal Scanner</h1>
          <p className="sub">RSI(14) + Nison candlestick reversals · daily bars from Yahoo Finance</p>
        </div>
        <div className="status">
          <div>
            <span className="k">Last scan</span>
            <span title={fmtLocal(state?.lastRun?.run_at)}>{fmtEt(state?.lastRun?.run_at)}</span>
            {state?.lastRun && <span className="muted"> · {state.lastRun.trigger}</span>}
          </div>
          <div>
            <span className="k">Next daily scan</span>
            <span title={fmtLocal(state?.nextScheduled)}>{fmtEt(state?.nextScheduled)}</span>
          </div>
          <div>
            <span className="k">Latest bar</span>
            <span>{lastBar ? fmtDate(lastBar) : "—"}</span>
            {intraday && <span className="badge prov">session in progress</span>}
          </div>
          <button className="primary" onClick={refresh} disabled={refreshing || loading}>
            {refreshing ? "Refreshing…" : "Refresh now"}
          </button>
        </div>
      </header>

      {error && (
        <div className="error" role="alert">
          {error} <button className="link" onClick={() => setError(null)}>dismiss</button>
        </div>
      )}
      {state?.lastRun && !state.lastRun.ok && <div className="error">Last scan had errors: {state.lastRun.error}</div>}

      {loading && !state ? (
        <div className="loading">Loading market data and running the first scan…</div>
      ) : state ? (
        <>
          <AlertsPanel alerts={state.alerts} days={state.scanDays} intraday={!!intraday} />

          <section className="toolbar">
            <form onSubmit={addTicker} className="add">
              <input
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                placeholder="Add ticker (e.g. SMH, IWM, AAPL)"
                maxLength={15}
                aria-label="Ticker symbol"
              />
              <button type="submit" disabled={adding || !symbol.trim()}>{adding ? "Adding…" : "Add & scan"}</button>
            </form>
            <span className="muted">{state.tickers.length}/{state.maxTickers} tickers on the watchlist · alerts list every symbol · last {state.scanDays} sessions · chart markers cover the full year</span>
          </section>

          <p className="legend-help">
            Scan log TRIX is daily TRIX3 vs TRIX5 on ln(close)—not Dash1 weekly TRIX2. On TRIX Dash1,{" "}
            <strong>TRIX2 ≤p10</strong> (weekly TRIX2 at/below the ticker 10th percentile, Champion 2/5/7) is display-only
            reversal context, not an auto-buy here or a Champion gate. TradingView TRIX scale ≠ Dash1 (often ~100×, e.g. MU).
            Pulse + Champion both BUY on Dash1 is a higher-conviction watch (display only).
          </p>

          <section className="grid">
            {state.tickers.map((t) => (
              <TickerCard
                key={t.symbol}
                t={t}
                alertDays={state.scanDays}
                onRemove={() => run(() => send("/api/tickers", "DELETE", { symbol: t.symbol }))}
                onAddNote={(body) => run(() => send("/api/notes", "POST", { symbol: t.symbol, body }))}
                onDeleteNote={(id) => run(() => send("/api/notes", "DELETE", { id }))}
              />
            ))}
          </section>
        </>
      ) : null}

      <footer>
        Educational screening tool, not investment advice. Candlestick signals are probabilistic and work best with
        confirmation and a predefined exit. Tiers grade how decisively a pattern shows a change of control (Nison); they
        are not backtested hit rates.
      </footer>
    </main>
  );
}
