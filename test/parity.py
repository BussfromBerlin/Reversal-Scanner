import json, sys, importlib.util

out, script = sys.argv[1], sys.argv[2]
spec = importlib.util.spec_from_file_location("nison", script)
nison = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nison)

data = nison.load_csv(f"{out}/ohlc.csv")
py = nison.scan(data, 250)
ts = json.load(open(f"{out}/ts.json"))

key = lambda r: (r["ticker"], str(r["date"]), r["pattern"])
py_rows = {key(r): r for r in py.to_dict("records")}
ts_rows = {key(r): r for r in ts["signals"]}
mism = 0
for k in sorted(set(py_rows) | set(ts_rows)):
    a, b = py_rows.get(k), ts_rows.get(k)
    if a is None or b is None:
        mism += 1; print("only in", "ts" if a is None else "py", k); continue
    for f in ["signal", "rsi_extreme", "rsi_today", "tier", "needs_confirm", "status", "signal_close", "invalidation", "move_since_pct"]:
        if a[f] != b[f]:
            mism += 1; print("diff", k, f, a[f], b[f])
order_py = [key(r) for r in py.to_dict("records")]
order_ts = [key(r) for r in ts["signals"]]
snap = nison.snapshot(data).to_dict("records")
ts_snap = {r["ticker"]: r for r in ts["snapshot"]}
for a in snap:
    b = ts_snap[a["ticker"]]
    for f in ["close", "rsi", "rsi_min_10d", "rsi_max_10d"]:
        if a[f] != b[f]:
            mism += 1; print("snapshot diff", a["ticker"], f, a[f], b[f])
print(f"python signals={len(py_rows)} ts signals={len(ts_rows)} mismatches={mism} "
      f"same_date_tier_order={[ (k[1]) for k in order_py] == [k[1] for k in order_ts]}")
