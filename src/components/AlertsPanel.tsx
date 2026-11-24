"use client";

import { useState } from "react";
import { fmtDate } from "./api";
import type { Alert } from "./types";

const STATUS_HELP: Record<string, string> = {
  pending: "No next session yet",
  confirmed: "Next session closed beyond the signal close",
  unconfirmed: "Next session did not close beyond the signal close",
  invalidated: "Price traded through the invalidation level",
};

function headline(alerts: Alert[]): string {
  if (!alerts.length) return "No reversal signals.";
  const bull = alerts.filter((a) => a.direction === "bull").length;
  const bear = alerts.length - bull;
  const prov = alerts.filter((a) => a.provisional).length;
  const parts = [bull && `${bull} bullish`, bear && `${bear} bearish`].filter(Boolean).join(", ");
  return `${alerts.length} signal${alerts.length > 1 ? "s" : ""} (${parts})${prov ? `, ${prov} provisional on today's intraday bar` : ""}.`;
}

export default function AlertsPanel({ alerts, days, intraday }: { alerts: Alert[]; days: number; intraday: boolean }) {
  const [showInvalid, setShowInvalid] = useState(false);
  const live = alerts.filter((a) => a.status !== "invalidated");
  const shown = showInvalid ? alerts : live;
  const confluence = new Map<string, number>();
  for (const a of live) confluence.set(`${a.date}|${a.direction}`, (confluence.get(`${a.date}|${a.direction}`) ?? 0) + 1);

  return (
    <section className="panel alerts">
      <div className="panel-head">
        <h2>Probable reversals</h2>
        <span className="muted">last {days} sessions · {headline(live)}</span>
        <label className="toggle">
          <input type="checkbox" checked={showInvalid} onChange={(e) => setShowInvalid(e.target.checked)} />
          show invalidated ({alerts.length - live.length})
        </label>
      </div>
      {intraday && (
        <p className="note-prov">
          The current session is still open. Any signal on today&apos;s bar is <b>PROVISIONAL (intraday)</b>: a candle is not a
          candle until it closes.
        </p>
      )}
      {shown.length === 0 ? (
        <p className="empty">No qualifying pattern with stretched RSI in the last {days} sessions.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Ticker</th><th>Date</th><th>Pattern</th><th>Direction</th><th>Tier</th><th>Status</th>
                <th className="num">Invalidation</th><th className="num">Signal close</th><th className="num">RSI extreme</th>
                <th className="num">Move since</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => {
                const conf = (confluence.get(`${a.date}|${a.direction}`) ?? 0) > 1;
                return (
                  <tr key={`${a.ticker}-${a.date}-${a.pattern}`} className={a.status === "invalidated" ? "dim" : ""}>
                    <td><a href={`#t-${a.ticker}`} className="tk">{a.ticker}</a></td>
                    <td>{fmtDate(a.date)}</td>
                    <td>
                      {a.pattern}
                      {a.needs_confirm && <span className="badge" title="Tier-1 style pattern: wait for the next session">needs confirmation</span>}
                      {conf && <span className="badge conf" title="Same-direction signal on another ticker that day">confluence</span>}
                    </td>
                    <td className={a.direction === "bull" ? "up" : "down"}>{a.direction === "bull" ? "▲ Bullish" : "▼ Bearish"}</td>
                    <td><span className={`tier t${a.tier}`}>T{a.tier}</span></td>
                    <td>
                      <span className={`st ${a.status}`} title={STATUS_HELP[a.status]}>{a.status}</span>
                      {a.provisional && <span className="badge prov">PROVISIONAL (intraday)</span>}
                    </td>
                    <td className="num strong">{a.invalidation.toFixed(2)}</td>
                    <td className="num">{a.signal_close.toFixed(2)}</td>
                    <td className="num">{a.rsi_extreme.toFixed(1)}</td>
                    <td className={`num ${a.move_since_pct >= 0 ? "up" : "down"}`}>
                      {a.status === "pending" ? "n/a" : `${a.move_since_pct > 0 ? "+" : ""}${a.move_since_pct.toFixed(2)}%`}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="legend-help">
        Tier 3 is actionable in the RSI zone; tier 2 is stronger with next-day confirmation; tier 1 is a watch-list alert until
        the next session confirms. Invalidation is the pattern&apos;s lowest low (bullish) or highest high (bearish).
      </p>
    </section>
  );
}
