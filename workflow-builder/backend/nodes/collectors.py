"""
Real collector node implementations — load CSV data filtered by upstream context.
"""
from __future__ import annotations
from datetime import timedelta
from typing import Any

import pandas as pd

from data_loaders import load_orders, load_trades, load_market_data, load_comms

CATALOG = [
    "trigger",
    "order_collector",
    "book_collector",
    "market_collector",
    "comms_collector",
    "order_extractor",
    "book_extractor",
    "market_extractor",
]


def _ctx(config: dict, inputs: dict, key: str, fallback: Any = None) -> Any:
    """Pull a value from upstream inputs first, then config, then fallback."""
    for payload in inputs.values():
        if isinstance(payload, dict) and key in payload:
            return payload[key]
    return config.get(key, fallback)


def run(node_type: str, config: dict, inputs: dict) -> dict:
    if node_type == "trigger":
        return _run_trigger(config, inputs)
    if node_type == "order_collector":
        return _run_order_collector(config, inputs)
    if node_type == "book_collector":
        return _run_book_collector(config, inputs)
    if node_type == "market_collector":
        return _run_market_collector(config, inputs)
    if node_type == "comms_collector":
        return _run_comms_collector(config, inputs)
    if node_type == "order_extractor":
        return _run_order_extractor(config, inputs)
    if node_type == "book_extractor":
        return _run_book_extractor(config, inputs)
    if node_type == "market_extractor":
        return _run_market_extractor(config, inputs)
    return {"status": "OK"}


# ---------------------------------------------------------------------------

def _run_trigger(config: dict, _inputs: dict) -> dict:
    return {
        "alert_id":       config.get("alert_id",   "FRO-001"),
        "alert_type":     config.get("alert_type", "fx_front_running"),
        "trader_id":      config.get("trader_id",  "SMITH_J"),
        "instrument":     config.get("instrument", "EUR/USD"),
        "window_minutes": int(config.get("window_minutes", 60)),
    }


def _run_order_collector(config: dict, inputs: dict) -> dict:
    trader_id      = _ctx(config, inputs, "trader_id",  "SMITH_J")
    instrument     = _ctx(config, inputs, "instrument", "EUR/USD")
    window_minutes = int(_ctx(config, inputs, "window_minutes", 60))

    df = load_orders(config.get("table", "orders.csv"))

    # Filter by entity_id (trader)
    mask = df["entity_id"].str.upper() == str(trader_id).upper()
    if instrument:
        mask &= df["symbol"].str.upper() == str(instrument).upper()

    filtered = df[mask].copy()
    records = _df_to_records(filtered)

    if not records:
        return {
            "status":  "WARN_NO_DATA",
            "rows":    0,
            "trader_id":  trader_id,
            "instrument": instrument,
            "orders":  [],
            "warning": f"No orders found for trader '{trader_id}' on '{instrument}'. Check trigger config — valid traders: SMITH_J, CHEN_W, GARCIA_M, PATEL_R, WILSON_T",
        }

    return {
        "status":     "OK",
        "rows":       len(records),
        "trader_id":  trader_id,
        "instrument": instrument,
        "orders":     records[:50],   # cap for SSE payload size
    }


def _run_book_collector(config: dict, inputs: dict) -> dict:
    trader_id  = _ctx(config, inputs, "trader_id",  "SMITH_J")
    instrument = _ctx(config, inputs, "instrument", "EUR/USD")

    df = load_trades(config.get("table", "trades.csv"))

    mask = df["entity_id"].str.upper() == str(trader_id).upper()
    if instrument:
        mask &= df["symbol"].str.upper() == str(instrument).upper()

    filtered = df[mask].copy()
    records  = _df_to_records(filtered)

    return {
        "status":     "OK",
        "rows":       len(records),
        "trader_id":  trader_id,
        "instrument": instrument,
        "trades":     records[:50],
    }


def _run_market_collector(config: dict, inputs: dict) -> dict:
    instrument = _ctx(config, inputs, "instrument", "EUR/USD")

    df = load_market_data(config.get("table", "market_data.csv"))
    mask = df["symbol"].str.upper() == str(instrument).upper()
    filtered = df[mask].copy()
    records  = _df_to_records(filtered)

    return {
        "status":     "OK",
        "rows":       len(records),
        "instrument": instrument,
        "snapshots":  records[:50],
    }


def _run_comms_collector(config: dict, inputs: dict) -> dict:
    trader_id = _ctx(config, inputs, "trader_id", "SMITH_J")

    df = load_comms(config.get("table", "comms.csv"))
    mask = df["entity_id"].str.upper() == str(trader_id).upper()
    filtered = df[mask].copy()
    records  = _df_to_records(filtered)

    # Surface keywords in content
    keywords = ["sell", "buy", "off", "position", "move", "now", "quick"]
    flagged = [r for r in records if any(k in r.get("content","").lower() for k in keywords)]

    return {
        "status":          "OK",
        "rows":            len(records),
        "trader_id":       trader_id,
        "flagged_comms":   len(flagged),
        "comms":           records[:20],
        "flagged_samples": flagged[:5],
    }


# ---------------------------------------------------------------------------
# Extractors — normalize and forward upstream collector data

def _run_order_extractor(config: dict, inputs: dict) -> dict:
    """Pass-through: forwards orders from the upstream order_collector."""
    merged: dict = {}
    for payload in inputs.values():
        if isinstance(payload, dict):
            merged.update(payload)
    orders = merged.get("orders", [])
    return {
        "status":       merged.get("status", "OK"),
        "record_count": len(orders),
        "trader_id":    merged.get("trader_id", config.get("trader_id", "UNKNOWN")),
        "instrument":   merged.get("instrument", config.get("instrument", "EUR/USD")),
        "orders":       orders,
    }


def _run_book_extractor(config: dict, inputs: dict) -> dict:
    """Pass-through: forwards trades from the upstream book_collector."""
    merged: dict = {}
    for payload in inputs.values():
        if isinstance(payload, dict):
            merged.update(payload)
    trades = merged.get("trades", [])
    return {
        "status":       merged.get("status", "OK"),
        "record_count": len(trades),
        "trader_id":    merged.get("trader_id", config.get("trader_id", "UNKNOWN")),
        "instrument":   merged.get("instrument", config.get("instrument", "EUR/USD")),
        "trades":       trades,
    }


def _run_market_extractor(config: dict, inputs: dict) -> dict:
    """Pass-through: forwards snapshots from the upstream market_collector."""
    merged: dict = {}
    for payload in inputs.values():
        if isinstance(payload, dict):
            merged.update(payload)
    snapshots = merged.get("snapshots", [])
    return {
        "status":       merged.get("status", "OK"),
        "record_count": len(snapshots),
        "instrument":   merged.get("instrument", config.get("instrument", "EUR/USD")),
        "snapshots":    snapshots,
    }


# ---------------------------------------------------------------------------

def _df_to_records(df: pd.DataFrame) -> list[dict]:
    records = []
    for _, row in df.iterrows():
        rec = {}
        for k, v in row.items():
            if pd.isna(v):
                rec[k] = None
            elif hasattr(v, "isoformat"):
                rec[k] = v.isoformat()
            else:
                rec[k] = v
        records.append(rec)
    return records
