"use client";

import { useState } from "react";
import Chart from "./Chart";
import { fmtDate, fmtEt } from "./api";
import type { TickerCard as T } from "./types";

export default function TickerCard({
  t, alertDays, onRemove, onAddNote, onDeleteNote,
}: {
  t: T;
  alertDays: number;
  onRemove: () => Promise<boolean>;
  onAddNote: (body: string) => Promise<boolean>;
  onDeleteNote: (id: number) => Promise<boolean>;
}) {
  const [tab, setTab] = useState<"log" | "notes">("log");
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const s = t.snapshot;
  const zone = s ? (s.rsi < 35 ? "oversold" : s.rsi > 65 ? "overbought" : "") : "";
  const prev = t.bars.length > 1 ? t.bars[t.bars.length - 2].c : null;
  const chg = s && prev ? (s.close / prev - 1) * 100 : null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setSaving(true);
    if (await onAddNote(draft)) setDraft("");
    setSaving(false);
  };

  return (
    <article className={`card${t.pulseChampionRowClass ? ` ${t.pulseChampionRowClass}` : ""}`} id={`t-${t.symbol}`}>
      <div className="card-head">
        <div>
          <h3>
            {t.symbol}
            {t.pulseChampionBlink === "26w" ? (
              <span className="pulse-champion-26w-badge" title="26 calendar weeks after rising-edge Pulse+Champion BUY">
                +26w
              </span>
            ) : null}
          </h3>
          <span className="muted name">{t.name}</span>
        </div>
        {s ? (
          <div className="stats">
            <span className="px">{s.close.toFixed(2)}</span>
            {chg !== null && <span className={chg >= 0 ? "up" : "down"}>{chg >= 0 ? "+" : ""}{chg.toFixed(2)}%</span>}
            <span className={`rsi ${zone}`} title="RSI(14), Wilder">RSI {s.rsi.toFixed(1)}{zone && ` · ${zone}`}</span>
            <span className="muted" title="Lowest / highest RSI over the last 10 sessions">10d {s.rsi_min_10d}–{s.rsi_max_10d}</span>
            {t.intraday && <span className="badge prov">intraday</span>}
          </div>
        ) : (
          <span className="muted">No data yet</span>
        )}
        {!t.isDefault && (
          <button
            className="link remove"
            onClick={() => { if (confirm(`Remove ${t.symbol}? Its scan log and notes are kept.`)) onRemove(); }}
          >
            remove
          </button>
        )}
      </div>

      {t.bars.length ? (
        <Chart bars={t.bars} rsi={t.rsi} markers={t.markers} alertDays={alertDays} />
      ) : (
        <div className="chart empty">No chart data</div>
      )}

      <div className="tabs">
        <button className={tab === "log" ? "on" : ""} onClick={() => setTab("log")}>Scan log ({t.log.length})</button>
        <button className={tab === "notes" ? "on" : ""} onClick={() => setTab("notes")}>Notes ({t.notes.length})</button>
      </div>

      {tab === "log" ? (
        <ul className="log">
          {t.log.length === 0 && <li className="muted">No scans yet.</li>}
          {t.log.map((l) => (
            <li key={l.id} className={l.error ? "err" : ""}>
              <div className="meta">
                {fmtEt(l.run_at)} · {l.trigger}
                {l.last_bar_date && <> · bar {fmtDate(l.last_bar_date)}</>}
                {l.provisional && <span className="badge prov" title="Scanned while the session was open">intraday bar</span>}
              </div>
              <div>{l.summary}</div>
              {l.trix_comment && (
                <div
                  className="trix-note"
                  title={l.trix3 != null && l.trix5 != null ? `TRIX3 ${l.trix3.toFixed(4)}, TRIX5 ${l.trix5.toFixed(4)}` : undefined}
                >
                  {l.trix_comment}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="notes">
          <form onSubmit={save}>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Your notes on ${t.symbol}: thesis, levels, what would change your mind…`}
              maxLength={4000}
              rows={3}
            />
            <button type="submit" disabled={saving || !draft.trim()}>{saving ? "Saving…" : "Save note"}</button>
          </form>
          <ul className="log">
            {t.notes.map((n) => (
              <li key={n.id}>
                <div className="meta">
                  {fmtEt(n.created_at)}
                  <button className="link" onClick={() => { if (confirm("Delete this note?")) onDeleteNote(n.id); }}>delete</button>
                </div>
                <div className="note-body">{n.body}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
