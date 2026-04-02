"""
Output node implementations — summary_builder and audit_record.
(excel_builder and ai_summary remain in executor.py as they need special deps.)
"""
from __future__ import annotations
from typing import Any

CATALOG = [
    "summary_builder",
    "order_summary", "trade_summary", "market_summary", "comms_summary",
    "combined_summary",
    "audit_record",
]


def _ctx(config: dict, inputs: dict, key: str, fallback: Any = None) -> Any:
    for payload in inputs.values():
        if isinstance(payload, dict) and key in payload:
            return payload[key]
    return config.get(key, fallback)


def run(node_type: str, config: dict, inputs: dict) -> dict:
    if node_type == "summary_builder":
        return _run_summary_builder(config, inputs)
    if node_type == "order_summary":
        return _run_order_summary(config, inputs)
    if node_type == "trade_summary":
        return _run_trade_summary(config, inputs)
    if node_type == "market_summary":
        return _run_market_summary(config, inputs)
    if node_type == "comms_summary":
        return _run_comms_summary(config, inputs)
    if node_type == "combined_summary":
        return _run_combined_summary(config, inputs)
    if node_type == "audit_record":
        return _run_audit_record(config, inputs)
    return {"status": "OK"}


# ---------------------------------------------------------------------------

def _run_summary_builder(config: dict, inputs: dict) -> dict:
    # Pull lifecycle and trade_metrics from upstream
    lifecycle     = _find(inputs, "initial_qty")
    trade_metrics = _find(inputs, "during_count")
    disposition_d = _find(inputs, "disposition")

    instrument = _ctx(config, inputs, "instrument", "EUR/USD")
    trader_id  = _ctx(config, inputs, "trader_id",  "TRADER_001")

    if lifecycle:
        qty       = lifecycle.get("initial_qty", 0)
        duration  = lifecycle.get("duration", "unknown duration")
        lc_status = lifecycle.get("status", "unknown status")
        order_sentence = (
            f"An order for {qty:,.0f} {instrument} was placed by {trader_id}, "
            f"lasting {duration} with {lc_status}."
        )
    else:
        order_sentence = f"Order lifecycle data unavailable for {instrument}."

    if trade_metrics:
        during = trade_metrics.get("during_count", 0)
        total  = trade_metrics.get("total_trades", during)
        trade_sentence = (
            f"{during} of {total} trades occurred during the focus order submission period in {instrument}."
        )
    else:
        trade_sentence = "Trade metrics data unavailable."

    return {
        "order_lifecycle_sentence": order_sentence,
        "trade_metrics_sentence":   trade_sentence,
    }


def _run_order_summary(config: dict, inputs: dict) -> dict:
    """Single summary for order lifecycle data."""
    lifecycle  = _find(inputs, "initial_qty")
    instrument = _ctx(config, inputs, "instrument", "EUR/USD")
    trader_id  = _ctx(config, inputs, "trader_id",  "UNKNOWN")

    if not lifecycle or lifecycle.get("initial_qty", 0) == 0:
        sentence = f"No order data available for {instrument}."
    else:
        qty        = lifecycle.get("initial_qty",  0)
        filled     = lifecycle.get("total_filled", 0)
        fill_rate  = lifecycle.get("fill_rate",    0.0)
        duration   = lifecycle.get("duration",     "unknown")
        lc_status  = lifecycle.get("status",       "unknown")
        order_count= lifecycle.get("order_count",  0)
        sentence = (
            f"{order_count} orders totalling {qty:,.0f} {instrument} by {trader_id}. "
            f"{filled:,.0f} filled ({fill_rate:.0%} fill rate) over {duration}. "
            f"Status: {lc_status}."
        )
    return {"order_summary": sentence, "order_lifecycle_sentence": sentence}


def _run_trade_summary(config: dict, inputs: dict) -> dict:
    """Single summary for trade metrics data."""
    metrics    = _find(inputs, "during_count")
    instrument = _ctx(config, inputs, "instrument", "EUR/USD")

    if not metrics:
        sentence = f"No trade data available for {instrument}."
    else:
        before = metrics.get("before_count", 0)
        during = metrics.get("during_count", 0)
        after  = metrics.get("after_count",  0)
        total  = metrics.get("total_trades", before + during + after)
        sentence = (
            f"{total} total trades in {instrument}. "
            f"{before} before / {during} during / {after} after the order window. "
            f"{'Elevated during-window concentration.' if during > before else 'Normal distribution pattern.'}"
        )
    return {"trade_summary": sentence, "trade_metrics_sentence": sentence}


def _run_market_summary(config: dict, inputs: dict) -> dict:
    """Single summary for market data snapshots."""
    snapshots  = []
    for payload in inputs.values():
        if isinstance(payload, dict):
            snapshots = snapshots or payload.get("snapshots", [])
    instrument = _ctx(config, inputs, "instrument", "EUR/USD")

    if not snapshots:
        sentence = f"No market data available for {instrument}."
    else:
        try:
            prices = [float(s.get("mid_price") or s.get("price") or 0) for s in snapshots if s.get("mid_price") or s.get("price")]
            if prices:
                lo, hi = min(prices), max(prices)
                move_bps = round((hi - lo) / lo * 10000, 1) if lo > 0 else 0
                sentence = (
                    f"{len(snapshots)} market snapshots for {instrument}. "
                    f"Price range: {lo:.4f}–{hi:.4f} ({move_bps} bps move). "
                    f"{'Elevated volatility detected.' if move_bps > 5 else 'Normal market conditions.'}"
                )
            else:
                sentence = f"{len(snapshots)} market snapshots loaded for {instrument}."
        except Exception:
            sentence = f"{len(snapshots)} market snapshots loaded for {instrument}."

    return {"market_summary": sentence}


def _run_comms_summary(config: dict, inputs: dict) -> dict:
    """Single summary for communications data."""
    comms_data = _find(inputs, "flagged_comms")
    instrument = _ctx(config, inputs, "instrument", "EUR/USD")
    trader_id  = _ctx(config, inputs, "trader_id",  "UNKNOWN")

    if not comms_data:
        sentence = f"No communications data found for {trader_id}."
    else:
        total   = comms_data.get("rows",          0)
        flagged = comms_data.get("flagged_comms",  0)
        samples = comms_data.get("flagged_samples", [])
        keywords = [s.get("content", "")[:40] for s in samples[:2]]
        kw_str = "; ".join(f'"{k}"' for k in keywords) if keywords else "none"
        sentence = (
            f"{total} comms reviewed for {trader_id}. "
            f"{flagged} flagged with suspicious keywords. "
            f"{'Sample: ' + kw_str if flagged > 0 else 'No suspicious language identified.'}"
        )
    return {"comms_summary": sentence}


def _run_combined_summary(config: dict, inputs: dict) -> dict:
    """
    Final combined summary — merges all individual summaries with disposition.
    Outputs order_lifecycle_sentence and trade_metrics_sentence for legacy display,
    plus a full combined narrative.
    """
    order_s  = _ctx(config, inputs, "order_summary",  None)
    trade_s  = _ctx(config, inputs, "trade_summary",  None)
    market_s = _ctx(config, inputs, "market_summary", None)
    comms_s  = _ctx(config, inputs, "comms_summary",  None)
    disp     = _ctx(config, inputs, "disposition",    "UNKNOWN")
    flags    = _ctx(config, inputs, "flag_count",     0)

    parts = [p for p in [order_s, trade_s, market_s, comms_s] if p]
    combined = (
        f"[{disp} — {flags} flags] " + " | ".join(parts)
        if parts else
        f"Workflow completed. Disposition: {disp}. Flag count: {flags}."
    )

    return {
        "combined_summary":           combined,
        "order_lifecycle_sentence":   order_s  or "Order data not available.",
        "trade_metrics_sentence":     trade_s  or "Trade data not available.",
        "market_summary":             market_s or "Market data not available.",
        "comms_summary":              comms_s  or "Comms data not available.",
    }


def _run_audit_record(config: dict, inputs: dict) -> dict:
    import json, time
    from pathlib import Path

    alert_id      = _ctx(config, inputs, "alert_id",   "ALERT")
    disposition_d = _find(inputs, "disposition")
    flag_data     = _find(inputs, "flags")

    retention = int(config.get("retention_years", 7))

    audit = {
        "alert_id":        alert_id,
        "timestamp_utc":   time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "retention_years": retention,
        "disposition":     disposition_d.get("disposition", "UNKNOWN") if disposition_d else "UNKNOWN",
        "flag_count":      flag_data.get("flag_count", 0) if flag_data else 0,
        "flags":           flag_data.get("flags", {})     if flag_data else {},
        "inputs_summary":  {uid: list(p.keys())[:5] for uid, p in inputs.items() if isinstance(p, dict)},
    }

    results_dir = Path(__file__).parent.parent.parent / "results"
    results_dir.mkdir(exist_ok=True)
    audit_path = results_dir / f"{alert_id}_audit.json"
    try:
        audit_path.write_text(json.dumps(audit, indent=2))
    except Exception:
        pass

    return {"audit_path": str(audit_path), "status": "OK"}


# ---------------------------------------------------------------------------

def _find(inputs: dict, key: str) -> dict | None:
    for payload in inputs.values():
        if isinstance(payload, dict) and key in payload:
            return payload
    return None
