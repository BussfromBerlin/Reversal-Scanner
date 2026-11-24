create table if not exists tickers (
  symbol text primary key,
  name text,
  is_default boolean not null default false,
  added_at timestamptz not null default now()
);

insert into tickers (symbol, name, is_default, added_at) values
  ('SPY', 'S&P 500', true, now() - interval '3 seconds'),
  ('QQQ', 'Nasdaq 100', true, now() - interval '2 seconds'),
  ('GLD', 'Gold', true, now() - interval '1 second')
on conflict (symbol) do nothing;

create table if not exists price_cache (
  symbol text primary key,
  fetched_at timestamptz not null default now(),
  intraday boolean not null default false,
  bars jsonb not null
);

create table if not exists scan_runs (
  id serial primary key,
  run_at timestamptz not null default now(),
  trigger text not null,
  ok boolean not null default true,
  error text
);

create table if not exists scan_log (
  id serial primary key,
  run_id integer not null references scan_runs(id),
  symbol text not null,
  run_at timestamptz not null default now(),
  last_bar_date date,
  close double precision,
  rsi double precision,
  provisional boolean not null default false,
  signals jsonb not null default '[]'::jsonb,
  summary text not null,
  error text
);
create index if not exists scan_log_symbol_idx on scan_log (symbol, run_at desc);

create table if not exists notes (
  id serial primary key,
  symbol text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists notes_symbol_idx on notes (symbol, created_at desc);
