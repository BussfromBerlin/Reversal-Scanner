import type { Bar, Signal, Snapshot } from "@/lib/scanner";

export type Alert = Signal & { provisional: boolean };

export type LogEntry = {
  id: number;
  symbol: string;
  run_at: string;
  last_bar_date: string | null;
  close: number | null;
  rsi: number | null;
  provisional: boolean;
  summary: string;
  trix3: number | null;
  trix5: number | null;
  trix_comment: string | null;
  error: string | null;
  trigger: string;
};

export type Note = { id: number; symbol: string; body: string; created_at: string };

export type TickerCard = {
  symbol: string;
  name: string | null;
  isDefault: boolean;
  fetchedAt: string | null;
  intraday: boolean;
  bars: Bar[];
  rsi: (number | null)[];
  markers: Alert[];
  snapshot: Snapshot | null;
  log: LogEntry[];
  notes: Note[];
  pulseChampionBlink?: "rising" | "26w" | null;
  pulseChampionRowClass?: string | null;
  pulseChampionNote?: string;
};

export type State = {
  tickers: TickerCard[];
  alerts: Alert[];
  lastRun: { run_at: string; trigger: string; ok: boolean; error: string | null } | null;
  nextScheduled: string;
  scanDays: number;
  maxTickers: number;
};
