"use client";

import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries, ColorType, createChart, createSeriesMarkers, CrosshairMode, LineSeries, LineStyle,
  type SeriesMarker, type Time, type UTCTimestamp,
} from "lightweight-charts";
import type { Bar } from "@/lib/scanner";
import type { Alert } from "./types";

const UP = "#26a69a";
const DOWN = "#ef5350";
const MUTED = "#6b7280";

function short(pattern: string): string {
  return pattern
    .replace("Bullish ", "Bull ")
    .replace("Bearish ", "Bear ")
    .replace("Engulfing", "Engulf");
}

type Legend = { date: string; o: number; h: number; l: number; c: number; rsi: number | null; signals: Alert[] } | null;

export default function Chart({
  bars, rsi, markers, alertDays,
}: { bars: Bar[]; rsi: (number | null)[]; markers: Alert[]; alertDays: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [legend, setLegend] = useState<Legend>(null);

  useEffect(() => {
    if (!ref.current || !bars.length) return;
    const chart = createChart(ref.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: "transparent" },
        textColor: "#9ca3af",
        fontSize: 11,
        panes: { separatorColor: "#1f2937", enableResize: false },
      },
      grid: { vertLines: { color: "#111827" }, horzLines: { color: "#111827" } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: "#1f2937" },
      timeScale: { borderColor: "#1f2937", rightOffset: 4 },
    });
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN,
    });
    candles.setData(bars.map((b) => ({ time: b.date as Time, open: b.o, high: b.h, low: b.l, close: b.c })));

    const byDay = new Map<string, Alert[]>();
    for (const m of markers) byDay.set(`${m.date}|${m.direction}`, [...(byDay.get(`${m.date}|${m.direction}`) ?? []), m]);
    const sm: SeriesMarker<Time>[] = [...byDay.values()]
      .map((group) => {
        const m = group[0];
        const bull = m.direction === "bull";
        const dead = group.every((g) => g.status === "invalidated");
        return {
          time: m.date as Time,
          position: bull ? "belowBar" : "aboveBar",
          shape: bull ? "arrowUp" : "arrowDown",
          color: dead ? MUTED : bull ? UP : DOWN,
          text: dead ? "" : group.map((g) => `${short(g.pattern)} T${g.tier}${g.provisional ? " (prov)" : ""}`).join(" + "),
        } as SeriesMarker<Time>;
      })
      .sort((a, b) => ((a.time as string) < (b.time as string) ? -1 : 1));
    createSeriesMarkers(candles, sm);

    const lastDate = bars[bars.length - 1].date;
    const windowStart = bars[Math.max(0, bars.length - alertDays)].date;
    const recentLive = markers.filter((m) => m.status !== "invalidated" && m.date >= windowStart).slice(-1)[0];
    if (recentLive) {
      candles.createPriceLine({
        price: recentLive.invalidation,
        color: recentLive.direction === "bull" ? UP : DOWN,
        lineStyle: LineStyle.Dashed,
        lineWidth: 1,
        axisLabelVisible: true,
        title: `invalidation (${short(recentLive.pattern)})`,
      });
    }

    const rsiSeries = chart.addSeries(
      LineSeries,
      { color: "#a78bfa", lineWidth: 1, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: "price", precision: 1, minMove: 0.1 } },
      1,
    );
    rsiSeries.setData(
      bars.flatMap((b, k) => (rsi[k] === null ? [] : [{ time: b.date as Time, value: rsi[k] as number }])),
    );
    for (const [price, color] of [[35, UP], [65, DOWN]] as const) {
      rsiSeries.createPriceLine({ price, color, lineStyle: LineStyle.Dotted, lineWidth: 1, axisLabelVisible: true, title: "" });
    }
    chart.panes()[1]?.setHeight(90);
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, bars.length - 90), to: bars.length + 3 });

    const index = new Map(bars.map((b, k) => [b.date, k]));
    const show = (date: string | undefined) => {
      const k = date ? index.get(date) : bars.length - 1;
      if (k === undefined) return setLegend(null);
      setLegend({ ...bars[k], rsi: rsi[k], signals: markers.filter((m) => m.date === bars[k].date) });
    };
    show(lastDate);
    chart.subscribeCrosshairMove((p) => {
      const t = p.time as string | UTCTimestamp | undefined;
      show(typeof t === "string" ? t : undefined);
    });
    return () => chart.remove();
  }, [bars, rsi, markers, alertDays]);

  return (
    <div className="chart-wrap">
      {legend && (
        <div className="legend">
          <span>{legend.date}</span>
          <span>O {legend.o.toFixed(2)}</span>
          <span>H {legend.h.toFixed(2)}</span>
          <span>L {legend.l.toFixed(2)}</span>
          <span className={legend.c >= legend.o ? "up" : "down"}>C {legend.c.toFixed(2)}</span>
          <span className="rsi-label">RSI {legend.rsi === null ? "—" : legend.rsi.toFixed(1)}</span>
          {legend.signals.map((s) => (
            <span key={s.pattern} className={s.status === "invalidated" ? "muted" : s.direction === "bull" ? "up" : "down"}>
              {s.pattern} T{s.tier} · {s.status} · inv {s.invalidation.toFixed(2)}
            </span>
          ))}
        </div>
      )}
      <div ref={ref} className="chart" />
    </div>
  );
}
