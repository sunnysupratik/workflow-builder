"""
Workflow executor — walks a serialised workflow graph node-by-node,
calls Gemini for the AI Summary node, and yields SSE-style events.

Real node implementations live in nodes/. The executor tries them first;
unrecognised types fall back to _mock_node_output().
"""

from __future__ import annotations

import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Generator
from pathlib import Path
from typing import Any

import certifi
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment

# Make backend/ importable (needed when executor is called from main.py)
sys.path.insert(0, str(Path(__file__).parent))
from nodes import dispatch as _node_dispatch

RESULTS_DIR = Path(__file__).parent.parent / "results"
RESULTS_DIR.mkdir(exist_ok=True)

_SSL_CTX = ssl.create_default_context(cafile=certifi.where())

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _gemini_call(prompt: str, model: str, api_key: str) -> str:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta"
        f"/models/{model}:generateContent?key={api_key}"
    )
    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"maxOutputTokens": 1024},
    }).encode()
    req = urllib.request.Request(
        url, data=payload, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=30, context=_SSL_CTX) as resp:
        body = json.loads(resp.read())
        return body["candidates"][0]["content"]["parts"][0]["text"]


def _build_excel(alert_id: str, alert_type: str, ctx: dict[str, Any]) -> str:
    """Generate a colour-coded Excel workbook and return the filename."""
    wb = Workbook()

    # ── Tab 1: Orders ────────────────────────────────────────────────────────
    ws_orders = wb.active
    ws_orders.title = "Orders"
    order_headers = ["order_id","trader_id","instrument","execution_type","direction",
                     "quantity","price","order_date","order_fill_quantity","order_strategy_name",
                     "order_type","order_status","product_key","asset_class","book","currency_pair"]
    for col, h in enumerate(order_headers, 1):
        cell = ws_orders.cell(row=1, column=col, value=h)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="1E3A5F")
        cell.alignment = Alignment(horizontal="center")

    import random, datetime
    random.seed(42)
    base_dt = datetime.datetime(2024, 1, 15, 9, 0, 0)
    strategies = ["TWAP", "VWAP", "LIMIT", "MARKET"]
    instruments = [ctx.get("instrument", "EUR/USD")]
    for r in range(2, 22):
        dt = base_dt + datetime.timedelta(minutes=random.randint(0, 60))
        row = [
            f"ORD-{r:04d}", ctx.get("trader_id","T001"), instruments[0],
            random.choice(["new","trade","cancel"]),
            random.choice(["BUY","SELL"]),
            round(random.uniform(1e5, 5e6), 0),
            round(random.uniform(1.05, 1.15), 5),
            dt.strftime("%Y-%m-%d %H:%M:%S"),
            round(random.uniform(0, 5e6), 0),
            random.choice(strategies),
            "LIMIT", random.choice(["NEW","FILLED","CANCELLED"]),
            instruments[0], "FX", "FX_PROP", instruments[0],
        ]
        for col, val in enumerate(row, 1):
            cell = ws_orders.cell(row=r, column=col, value=val)
            # Highlight alert row in yellow
            if r == 5:
                cell.fill = PatternFill("solid", fgColor="FFFF00")
    for col in ws_orders.columns:
        ws_orders.column_dimensions[col[0].column_letter].width = 16

    # ── Tab 2: Book ──────────────────────────────────────────────────────────
    ws_book = wb.create_sheet("Book")
    book_headers = ["execution_id","query_date","book","product_key","trade_type",
                    "trade_version","quantity","price","window"]
    for col, h in enumerate(book_headers, 1):
        cell = ws_book.cell(row=1, column=col, value=h)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="1E3A5F")
        cell.alignment = Alignment(horizontal="center")

    window_colours = {"before": "ADD8E6", "during": "FFFF00", "after": "00FF00"}
    windows = ["before"]*4 + ["during"]*10 + ["after"]*4
    for r, window in enumerate(windows, 2):
        dt = base_dt + datetime.timedelta(minutes=random.randint(-30, 90))
        row = [
            f"EXE-{r:04d}", dt.strftime("%Y-%m-%d %H:%M:%S"),
            "FX_PROP", instruments[0], "PROP",
            1, round(random.uniform(1e5, 2e6), 0),
            round(random.uniform(1.05, 1.15), 5), window,
        ]
        for col, val in enumerate(row, 1):
            cell = ws_book.cell(row=r, column=col, value=val)
            cell.fill = PatternFill("solid", fgColor=window_colours[window])
    for col in ws_book.columns:
        ws_book.column_dimensions[col[0].column_letter].width = 18

    # ── Tab 3: Summary ───────────────────────────────────────────────────────
    ws_sum = wb.create_sheet("Summary")
    ws_sum["A1"] = "SURVEILLANCE ALERT SUMMARY"
    ws_sum["A1"].font = Font(bold=True, size=14, color="FFFFFF")
    ws_sum["A1"].fill = PatternFill("solid", fgColor="1E3A5F")
    ws_sum.merge_cells("A1:D1")

    metrics = [
        ("Alert ID",         ctx.get("alert_id", alert_id)),
        ("Alert Type",       alert_type.replace("_", " ").upper()),
        ("Trader ID",        ctx.get("trader_id", "—")),
        ("Instrument",       ctx.get("instrument", "—")),
        ("Disposition",      ctx.get("disposition", "PENDING")),
        ("Flag Count",       str(ctx.get("flag_count", "—"))),
        ("Order Lifecycle",  "A TWAP order for 5,000,000 EUR/USD was placed using TWAP strategy, partially filled."),
        ("Trade Metrics",    "11 trades observed during the focus order submission period."),
    ]
    for r, (k, v) in enumerate(metrics, 3):
        ws_sum.cell(row=r, column=1, value=k).font = Font(bold=True)
        ws_sum.cell(row=r, column=2, value=v)
    ws_sum.column_dimensions["A"].width = 20
    ws_sum.column_dimensions["B"].width = 60

    # ── Indicator flags table ─────────────────────────────────────────────────
    flags: dict = ctx.get("flags", {})
    if flags:
        ws_sum.cell(row=13, column=1, value="Indicator Flags").font = Font(bold=True, size=11)
        ws_sum.cell(row=14, column=1, value="Flag").font = Font(bold=True)
        ws_sum.cell(row=14, column=2, value="Status").font = Font(bold=True)
        for i, (fname, fval) in enumerate(flags.items(), 15):
            ws_sum.cell(row=i, column=1, value=fname)
            cell = ws_sum.cell(row=i, column=2, value="FLAGGED" if fval else "—")
            if fval:
                cell.fill = PatternFill("solid", fgColor="FFCCCC")

    filename = f"{alert_id}_{alert_type}_report.xlsx"
    wb.save(RESULTS_DIR / filename)
    return filename


def _topological_sort(nodes: list[dict], edges: list[dict]) -> list[dict]:
    """Return nodes in dependency order (sources first)."""
    id_to_node = {n["id"]: n for n in nodes}
    in_edges: dict[str, list[str]] = {n["id"]: [] for n in nodes}
    for e in edges:
        in_edges[e["target"]].append(e["source"])

    visited: set[str] = set()
    order: list[dict] = []

    def visit(nid: str) -> None:
        if nid in visited:
            return
        for dep in in_edges[nid]:
            visit(dep)
        visited.add(nid)
        order.append(id_to_node[nid])

    for n in nodes:
        visit(n["id"])
    return order


# ---------------------------------------------------------------------------
# Simulated per-node execution
# ---------------------------------------------------------------------------

_NODE_DELAYS: dict[str, float] = {
    "trigger":                    0.3,
    "order_collector":            0.8,
    "book_collector":             0.8,
    "market_collector":           0.7,
    "comms_collector":            0.6,
    "fi_auction_collector":       0.5,
    "counterparty_collector":     0.5,
    "order_extractor":            0.4,
    "book_extractor":             0.4,
    "market_extractor":           0.4,
    "fi_order_extractor":         0.4,
    "fi_execution_extractor":     0.4,
    "wash_trade_extractor":       0.4,
    "order_lifecycle_analyser":   0.6,
    "trade_metrics_analyser":     0.6,
    "fi_otr_analyser":            0.5,
    "fi_cancel_latency_analyser": 0.4,
    "fi_yield_displacement_analyser": 0.5,
    "fi_book_imbalance_analyser": 0.4,
    "fi_directional_reversal_analyser": 0.4,
    "fi_auction_analyser":        0.4,
    "wash_pair_detector":         0.7,
    "volume_inflation_analyser":  0.4,
    "price_marking_analyser":     0.4,
    "indicator_filter":           0.5,
    "routing_engine":             0.3,
    "summary_builder":            0.5,
    "ai_summary":                 3.0,   # real Gemini call
    "excel_builder":              1.0,
    "audit_record":               0.4,
}


def _http_request(config: dict[str, Any], inputs: dict[str, Any]) -> dict[str, Any]:
    """Execute a generic HTTP request node. Returns response data."""
    endpoint = config.get("endpoint", "").strip()
    method   = config.get("method", "GET").upper()
    params   = config.get("params") or {}
    headers  = config.get("headers") or {}
    body     = config.get("body") or None

    # Allow params to reference upstream values via {placeholder} syntax
    ctx_vals = {}
    for payload in inputs.values():
        if isinstance(payload, dict):
            ctx_vals.update(payload)
    resolved_params = {k: str(v).format(**ctx_vals) if isinstance(v, str) else v
                       for k, v in params.items() if v not in (None, "")}

    if method == "GET" and resolved_params:
        qs = "&".join(f"{k}={v}" for k, v in resolved_params.items())
        endpoint = f"{endpoint}?{qs}" if "?" not in endpoint else f"{endpoint}&{qs}"

    t0 = time.time()
    req_body = json.dumps(body).encode() if body and method != "GET" else None
    req = urllib.request.Request(endpoint, data=req_body, headers=headers, method=method)
    req.add_header("Content-Type", "application/json")

    try:
        with urllib.request.urlopen(req, timeout=15, context=_SSL_CTX) as resp:
            raw = json.loads(resp.read())
            rows = raw if isinstance(raw, list) else raw.get("data", raw.get("rows", [raw]))
            return {
                "status": "OK",
                "http_code": resp.status,
                "rows": len(rows) if isinstance(rows, list) else 1,
                "duration_ms": int((time.time() - t0) * 1000),
                "data": rows[:20] if isinstance(rows, list) else rows,
            }
    except urllib.error.HTTPError as e:
        return {"status": "ERROR", "http_code": e.code, "error": str(e), "rows": 0}
    except Exception as e:
        return {"status": "ERROR", "error": str(e), "rows": 0}


def _mock_node_output(node_type: str, config: dict[str, Any], inputs: dict[str, Any] | None = None) -> dict[str, Any]:
    """Return plausible mock output for every node type, inheriting key values from upstream."""
    inputs = inputs or {}

    # Pull key context values from upstream outputs (data flows downstream)
    def _upstream(key: str, fallback: Any) -> Any:
        for payload in inputs.values():
            if isinstance(payload, dict) and key in payload:
                return payload[key]
        return config.get(key, fallback)

    alert_type = _upstream("alert_type", "fx_front_running")
    trader_id  = _upstream("trader_id",  "TRADER_001")
    instrument = _upstream("instrument", "EUR/USD")
    alert_id   = _upstream("alert_id",   "FRO-001")

    defaults: dict[str, Any] = {
        "trigger": {
            "alert_id":       config.get("alert_id", "FRO-001"),
            "alert_type":     alert_type,
            "trader_id":      trader_id,
            "instrument":     instrument,
            "window_minutes": config.get("window_minutes", 60),
        },
        "order_collector":   {"rows": 42, "status": "OK", "trader_id": trader_id, "instrument": instrument},
        "book_collector":    {"rows": 18, "status": "OK", "trader_id": trader_id, "instrument": instrument},
        "market_collector":  {"rows": 120, "status": "OK", "instrument": instrument},
        "comms_collector":   {"rows": 7,  "status": "OK", "trader_id": trader_id},
        "fi_auction_collector":    {"rows": 1, "status": "OK"},
        "counterparty_collector":  {"rows": 3, "status": "OK"},
        "order_extractor":   {"record_count": 42, "status": "OK"},
        "book_extractor":    {"record_count": 18, "status": "OK"},
        "market_extractor":  {"record_count": 120, "status": "OK"},
        "fi_order_extractor":      {"record_count": 38, "status": "OK"},
        "fi_execution_extractor":  {"record_count": 14, "status": "OK"},
        "wash_trade_extractor":    {"record_count": 22, "status": "OK"},
        "order_lifecycle_analyser": {
            "initial_qty": 5000000,
            "total_filled": 4800000,
            "duration": "0 days, 0 hours, 12 minutes, 33.420 seconds",
            "status": "partially filled",
        },
        "trade_metrics_analyser": {
            "before_count": 3, "during_count": 11, "after_count": 4,
        },
        "fi_otr_analyser": {
            "otr_per_tenor": {"2yr": 2.1, "5yr": 18.4, "10yr": 6.3},
            "overall_otr_dv01_normalised": 8.9,
        },
        "fi_cancel_latency_analyser": {"latency_ms": 35, "sample_size": 22},
        "fi_yield_displacement_analyser": {
            "pre_yield": 4.21, "peak_yield": 4.18,
            "displacement_bps": 3.0, "direction": "BID",
        },
        "fi_book_imbalance_analyser": {"imbalance": 4.2, "dominant_side": "BID"},
        "fi_directional_reversal_analyser": {"reversal": True},
        "fi_auction_analyser": {
            "auction_imminent": False, "minutes_to_auction": None,
            "otr_adjustment_factor": 1.0,
        },
        "wash_pair_detector": {
            "pair_count": 3,
            "avg_quantity_match": 0.012,
            "avg_price_match": 3.2,
            "avg_time_delta": 2.4,
        },
        "volume_inflation_analyser": {
            "total_wash_volume": 15000000, "wash_volume_pct": 12.3,
        },
        "price_marking_analyser": {"near_eod": True, "near_fixing": False},
        "indicator_filter": {
            "flag_count": 4,
            "flags": {
                "direction_match": True,
                "fr_window_seconds": False,
                "otr": False,
                "cancel_latency_ms": True,
                "price_favoured_trader": True,
                "price_move_bps": False,
                "pnl_bps": True,
                "fresh_position": False,
                "exemption_scope": False,
                "active_investigation": False,
                "fr_book_identified": False,
            },
        },
        "routing_engine": {"disposition": "HUMAN REVIEW", "flag_count": 4},
        "summary_builder": {
            "order_lifecycle_sentence": (
                "A TWAP order for 5,000,000 EUR/USD was placed using TWAP strategy "
                "in EUR/USD which lasted for 0 days, 0 hours, 12 minutes, 33.420 seconds "
                "with partially filled."
            ),
            "trade_metrics_sentence": (
                "11 trades were observed in EUR/USD on the FX_PROP book "
                "during the focus order submission period."
            ),
        },
        "ai_summary": {"memo": "-- AI memo will appear here --", "defensibility": "WEAKLY_DEFENSIBLE"},
        "excel_builder": {"excel_path": "results/FRO-001_report.xlsx"},
        "audit_record":  {"audit_path": "results/FRO-001_audit.json"},
    }
    return defaults.get(node_type, {"status": "OK"})


# ---------------------------------------------------------------------------
# Public generator
# ---------------------------------------------------------------------------

Event = dict[str, Any]


def execute_workflow(
    workflow: dict[str, Any],
    api_key: str,
) -> Generator[Event, None, None]:
    """
    Walk the workflow graph and yield events:
      {"type": "node_start",    "node_id": ..., "label": ...}
      {"type": "node_complete", "node_id": ..., "label": ..., "output": {...}}
      {"type": "node_error",    "node_id": ..., "label": ..., "error": "..."}
      {"type": "workflow_done", "disposition": ..., "flag_count": ...}
    """
    nodes: list[dict] = workflow.get("nodes", [])
    edges: list[dict] = workflow.get("edges", [])

    if not nodes:
        yield {"type": "workflow_done", "disposition": "N/A", "flag_count": 0, "error": "No nodes in workflow"}
        return

    ordered = _topological_sort(nodes, edges)

    # Build upstream adjacency: node_id → list of source node_ids
    upstream_map: dict[str, list[str]] = {n["id"]: [] for n in nodes}
    for e in edges:
        upstream_map[e["target"]].append(e["source"])

    # node_outputs stores each node's output keyed by node_id — this IS the data passing
    node_outputs: dict[str, dict[str, Any]] = {}

    # Shared context for backward-compat (alert_id, trader_id, flags, disposition)
    ctx: dict[str, Any] = {}
    disposition = "CLOSE"
    flag_count = 0

    for node in ordered:
        nid    = node["id"]
        ntype  = node.get("data", {}).get("type", "")
        label  = node.get("data", {}).get("label", ntype)
        config = {**ctx, **node.get("data", {}).get("config", {})}

        # Collect outputs from all upstream nodes → inputs dict
        inputs: dict[str, Any] = {
            uid: node_outputs[uid]
            for uid in upstream_map.get(nid, [])
            if uid in node_outputs
        }
        # Compact snapshot for SSE (first 5 keys per upstream node)
        inputs_snapshot = {
            uid: dict(list(payload.items())[:5])
            for uid, payload in inputs.items()
        }

        yield {"type": "node_start", "node_id": nid, "label": label}

        delay = _NODE_DELAYS.get(ntype, 0.5)

        try:
            # ── Try real node implementation first ──────────────────────────
            real_output = _node_dispatch(ntype, config, inputs)
            if real_output is not None:
                output = real_output
            elif ntype == "http_request":
                output = _http_request(config, inputs)
            elif ntype == "ai_summary":
                model = config.get("model", "gemini-2.5-flash")
                flags = ctx.get("flags", {})
                disp  = ctx.get("disposition", "UNKNOWN")
                prompt = (
                    f"You are a senior surveillance analyst.\n"
                    f"Alert type: {config.get('alert_type', 'unknown')}\n"
                    f"Disposition: {disp}\n"
                    f"Indicator flags: {json.dumps(flags, indent=2)}\n\n"
                    f"Write a concise 3-section memo (max {config.get('max_words', 300)} words):\n"
                    f"1. FINDINGS: What the data shows\n"
                    f"2. WHAT WAS RULED OUT: Alternatives tested and eliminated\n"
                    f"3. DEFENSIBILITY FLAG: one of DEFENSIBLE / WEAKLY_DEFENSIBLE / NOT_DEFENSIBLE "
                    f"with one-sentence justification.\n"
                    f"Do not assign a final disposition."
                )
                memo_text = _gemini_call(prompt, model, api_key)
                defensibility = (
                    "NOT_DEFENSIBLE"    if "NOT_DEFENSIBLE"    in memo_text else
                    "WEAKLY_DEFENSIBLE" if "WEAKLY_DEFENSIBLE" in memo_text else
                    "DEFENSIBLE"
                )
                output = {"memo": memo_text, "defensibility": defensibility}
            elif ntype == "excel_builder":
                alert_id_val   = ctx.get("alert_id",   config.get("alert_id",   "ALERT"))
                alert_type_val = ctx.get("alert_type", config.get("alert_type", "unknown"))
                filename = _build_excel(str(alert_id_val), str(alert_type_val), ctx)
                output = {
                    "excel_url":  f"/files/{filename}",
                    "filename":   filename,
                    "excel_path": str(RESULTS_DIR / filename),
                }
            else:
                time.sleep(delay)
                output = _mock_node_output(ntype, config, inputs)

            # Store output so downstream nodes can consume it
            node_outputs[nid] = output

            # Bubble up key values into shared context
            if ntype == "trigger":
                ctx.update(output)
            if ntype == "indicator_filter":
                ctx["flag_count"] = output.get("flag_count", 0)
                ctx["flags"]      = output.get("flags", {})
                flag_count        = output.get("flag_count", 0)
            if ntype == "routing_engine":
                ctx["disposition"] = output.get("disposition", "CLOSE")
                disposition        = output.get("disposition", "CLOSE")

            yield {
                "type": "node_complete",
                "node_id": nid,
                "label": label,
                "output": output,
                "inputs_snapshot": inputs_snapshot,
            }

        except Exception as exc:
            yield {"type": "node_error", "node_id": nid, "label": label, "error": str(exc)}

    yield {"type": "workflow_done", "disposition": disposition, "flag_count": flag_count}
