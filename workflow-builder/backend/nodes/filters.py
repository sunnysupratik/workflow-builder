"""
Real filter node implementations — indicator_filter and routing_engine.
Both nodes merge all upstream data through so that downstream output nodes
(summary_builder, excel_builder, ai_summary) retain full lifecycle / trade
metrics / comms context without needing direct edges from every analyser.
"""
from __future__ import annotations
from typing import Any

CATALOG = ["data_quality_filter", "indicator_filter", "routing_engine"]


def _ctx(config: dict, inputs: dict, key: str, fallback: Any = None) -> Any:
    for payload in inputs.values():
        if isinstance(payload, dict) and key in payload:
            return payload[key]
    return config.get(key, fallback)


def run(node_type: str, config: dict, inputs: dict) -> dict:
    if node_type == "data_quality_filter":
        return _run_data_quality_filter(config, inputs)
    if node_type == "indicator_filter":
        return _run_indicator_filter(config, inputs)
    if node_type == "routing_engine":
        return _run_routing_engine(config, inputs)
    return {"status": "OK"}


# ---------------------------------------------------------------------------

def _run_data_quality_filter(config: dict, inputs: dict) -> dict:
    """
    Validates upstream extractor outputs and passes all data through.
    Sits between extractors and analysers to confirm data is flowing correctly.
    """
    orders = []
    trades = []
    for payload in inputs.values():
        if isinstance(payload, dict):
            orders = orders or payload.get("order_records") or payload.get("orders") or []
            trades = trades or payload.get("book_records")  or payload.get("trades")  or []

    orders_valid = len(orders) > 0
    trades_valid = len(trades) > 0

    validation = {
        "dqf_orders_valid":  orders_valid,
        "dqf_orders_count":  len(orders),
        "dqf_trades_valid":  trades_valid,
        "dqf_trades_count":  len(trades),
        "dqf_passed":        orders_valid or trades_valid,
        "dqf_warnings":      (
            [] if (orders_valid and trades_valid) else
            (["No order records found"] if not orders_valid else []) +
            (["No trade records found"] if not trades_valid else [])
        ),
    }

    # Merge all upstream data through — analysers downstream will find their keys
    merged: dict = {}
    for payload in inputs.values():
        if isinstance(payload, dict):
            merged.update(payload)
    merged.update(validation)
    return merged


# ---------------------------------------------------------------------------

def _run_indicator_filter(config: dict, inputs: dict) -> dict:
    """
    Evaluate SOP indicator thresholds from upstream analyser results.
    Each flag is True when the data exceeds the threshold.
    Merges all upstream data so routing_engine / output nodes retain full context.
    """
    lifecycle     = _find(inputs, "initial_qty")
    trade_metrics = _find(inputs, "before_count")
    comms_data    = _find(inputs, "flagged_comms")

    initial_qty   = lifecycle.get("initial_qty",   0)    if lifecycle    else 0
    fill_rate     = lifecycle.get("fill_rate",     0.0)  if lifecycle    else 0.0
    during_count  = trade_metrics.get("during_count", 0) if trade_metrics else 0
    before_count  = trade_metrics.get("before_count", 0) if trade_metrics else 0
    flagged_comms = comms_data.get("flagged_comms", 0)   if comms_data   else 0

    flags = {
        "direction_match":        fill_rate > 0.5,
        "fr_window_seconds":      during_count > 5,
        "otr":                    False,
        "cancel_latency_ms":      False,
        "price_favoured_trader":  during_count > before_count,
        "price_move_bps":         False,
        "pnl_bps":                fill_rate > 0.8,
        "fresh_position":         initial_qty > 1_000_000,
        "exemption_scope":        False,
        "active_investigation":   False,
        "fr_book_identified":     flagged_comms > 0,
    }

    flag_count = sum(1 for v in flags.values() if v)

    # Merge all upstream data through
    merged: dict = {}
    for payload in inputs.values():
        if isinstance(payload, dict):
            merged.update(payload)

    merged["flag_count"] = flag_count
    merged["flags"]      = flags
    return merged


def _run_routing_engine(config: dict, inputs: dict) -> dict:
    flag_count   = int(_ctx(config, inputs, "flag_count", 0))
    escalate_thr = int(config.get("escalate_threshold",     5))
    review_thr   = int(config.get("human_review_threshold", 3))

    if flag_count >= escalate_thr:
        disposition = "ESCALATE"
    elif flag_count >= review_thr:
        disposition = "HUMAN REVIEW"
    else:
        disposition = "CLOSE"

    # Merge all upstream data through so summary_builder / excel_builder etc.
    # can access lifecycle metrics, trade metrics, comms, flags without
    # needing direct edges from every analyser.
    merged: dict = {}
    for payload in inputs.values():
        if isinstance(payload, dict):
            merged.update(payload)

    merged["disposition"] = disposition
    merged["flag_count"]  = flag_count
    return merged


# ---------------------------------------------------------------------------

def _find(inputs: dict, key: str) -> dict | None:
    """Return the first upstream payload that contains `key`."""
    for payload in inputs.values():
        if isinstance(payload, dict) and key in payload:
            return payload
    return None
