"""
Real analyser node implementations — compute metrics from upstream collector output.
"""
from __future__ import annotations
from datetime import datetime, timedelta
from typing import Any

import pandas as pd

CATALOG = [
    "order_extractor",
    "book_extractor",
    "order_lifecycle_analyser",
    "trade_metrics_analyser",
]


def _ctx(config: dict, inputs: dict, key: str, fallback: Any = None) -> Any:
    for payload in inputs.values():
        if isinstance(payload, dict) and key in payload:
            return payload[key]
    return config.get(key, fallback)


def _upstream_list(inputs: dict, key: str) -> list[dict]:
    """Pull the first list found in upstream outputs under `key`."""
    for payload in inputs.values():
        if isinstance(payload, dict) and isinstance(payload.get(key), list):
            return payload[key]
    return []


def run(node_type: str, config: dict, inputs: dict) -> dict:
    if node_type == "order_extractor":
        return _run_order_extractor(config, inputs)
    if node_type == "book_extractor":
        return _run_book_extractor(config, inputs)
    if node_type == "order_lifecycle_analyser":
        return _run_lifecycle(config, inputs)
    if node_type == "trade_metrics_analyser":
        return _run_trade_metrics(config, inputs)
    return {"status": "OK"}


# ---------------------------------------------------------------------------

def _run_order_extractor(config: dict, inputs: dict) -> dict:
    orders = _upstream_list(inputs, "orders")
    if not orders:
        return {"record_count": 0, "status": "OK", "order_records": []}

    # Label OWN vs CLIENT rows (simplistic: all are OWN for a single trader)
    for r in orders:
        r["row_type"] = "OWN"

    return {
        "status":        "OK",
        "record_count":  len(orders),
        "order_records": orders,
    }


def _run_book_extractor(config: dict, inputs: dict) -> dict:
    trades = _upstream_list(inputs, "trades")
    if not trades:
        return {"record_count": 0, "status": "OK", "book_records": []}

    return {
        "status":       "OK",
        "record_count": len(trades),
        "book_records": trades,
    }


def _run_lifecycle(config: dict, inputs: dict) -> dict:
    orders = _upstream_list(inputs, "order_records") or _upstream_list(inputs, "orders")
    if not orders:
        return {
            "initial_qty": 0, "total_filled": 0,
            "duration": "0 seconds", "status": "no data",
        }

    df = pd.DataFrame(orders)
    if "quantity" in df.columns:
        df["quantity"] = pd.to_numeric(df["quantity"], errors="coerce").fillna(0)
    if "timestamp" in df.columns:
        df["timestamp"] = pd.to_datetime(df["timestamp"], errors="coerce")

    # Separate BUY and SELL; measure fill rate on the dominant direction
    buy_df  = df[df["side"].str.upper() == "BUY"]  if "side" in df.columns else df
    initial_qty  = float(buy_df["quantity"].sum()) if "quantity" in df.columns else 0
    total_filled = float(
        buy_df.loc[buy_df["status"].str.upper() == "FILLED", "quantity"].sum()
    ) if "status" in df.columns else 0

    duration_str = "unknown"
    if "timestamp" in df.columns and df["timestamp"].notna().any():
        t_sorted = df["timestamp"].dropna().sort_values()
        delta: timedelta = t_sorted.iloc[-1] - t_sorted.iloc[0]
        secs = int(delta.total_seconds())
        h, rem = divmod(secs, 3600)
        m, s   = divmod(rem, 60)
        duration_str = f"{h}h {m}m {s}s"

    fill_rate = round(min(total_filled / initial_qty, 1.0), 4) if initial_qty > 0 else 0.0
    statuses = df["status"].str.upper().value_counts().to_dict() if "status" in df.columns else {}
    lifecycle_status = (
        "fully filled"    if fill_rate >= 0.99 else
        "partially filled" if fill_rate > 0     else
        "cancelled"
    )

    return {
        "initial_qty":      initial_qty,
        "total_filled":     total_filled,
        "fill_rate":        fill_rate,
        "duration":         duration_str,
        "status":           lifecycle_status,
        "status_breakdown": statuses,
        "order_count":      len(orders),
    }


def _run_trade_metrics(config: dict, inputs: dict) -> dict:
    trades = _upstream_list(inputs, "book_records") or _upstream_list(inputs, "trades")
    lifecycle = {}
    for payload in inputs.values():
        if isinstance(payload, dict) and "initial_qty" in payload:
            lifecycle = payload
            break

    if not trades:
        return {"before_count": 0, "during_count": 0, "after_count": 0}

    df = pd.DataFrame(trades)
    if "timestamp" in df.columns:
        df["timestamp"] = pd.to_datetime(df["timestamp"], errors="coerce")

    # Use config windows (default 30 min each side of median timestamp)
    pre_min  = int(config.get("window_pre_minutes",  30))
    post_min = int(config.get("window_post_minutes", 30))

    if "timestamp" in df.columns and df["timestamp"].notna().any():
        ts_sorted = df["timestamp"].dropna().sort_values()
        midpoint  = ts_sorted.iloc[len(ts_sorted) // 2]
        pre_start  = midpoint - timedelta(minutes=pre_min)
        post_end   = midpoint + timedelta(minutes=post_min)

        before_count = int((df["timestamp"] < pre_start).sum())
        during_count = int(((df["timestamp"] >= pre_start) & (df["timestamp"] <= post_end)).sum())
        after_count  = int((df["timestamp"] > post_end).sum())
    else:
        before_count = during_count = after_count = 0

    return {
        "before_count": before_count,
        "during_count": during_count,
        "after_count":  after_count,
        "total_trades": len(trades),
    }
