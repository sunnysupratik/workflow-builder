"""
Workflow Builder — FastAPI backend
Endpoints:
  GET  /api/node-types          → node catalog + categories
  POST /api/workflow/execute    → SSE stream of node execution events
  GET  /api/health              → liveness check
"""

from __future__ import annotations

import csv
import json
import os
import ssl
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Optional

import certifi
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from executor import execute_workflow, RESULTS_DIR
from node_catalog import CATEGORIES, NODE_CATALOG

load_dotenv(dotenv_path=Path(__file__).parent.parent / ".env")
API_KEY  = os.getenv("GOOGLE_API_KEY", "")
DATA_DIR   = Path(__file__).parent / "data"
ALERTS_FILE = Path(__file__).parent / "alerts.json"
_SSL_CTX = ssl.create_default_context(cafile=certifi.where())


def _read_csv(filename: str) -> list[dict]:
    path = DATA_DIR / filename
    if not path.exists():
        return []
    with open(path, newline="") as f:
        return list(csv.DictReader(f))

app = FastAPI(title="Surveillance Workflow Builder API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve generated Excel/JSON files
app.mount("/files", StaticFiles(directory=str(RESULTS_DIR)), name="files")


# ── Health ───────────────────────────────────────────────────────────────────

@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "api_key_set": bool(API_KEY)}


# ── Node catalog ─────────────────────────────────────────────────────────────

@app.get("/api/node-types")
def node_types() -> dict:
    return {"categories": CATEGORIES, "nodes": NODE_CATALOG}


# ── Alerts ───────────────────────────────────────────────────────────────────

@app.get("/api/alerts")
def list_alerts() -> dict:
    if not ALERTS_FILE.exists():
        return {"alerts": []}
    alerts = json.loads(ALERTS_FILE.read_text())
    return {"alerts": alerts}


@app.get("/api/alerts/{alert_id}")
def get_alert(alert_id: str) -> dict:
    if not ALERTS_FILE.exists():
        raise HTTPException(status_code=404, detail="alerts.json not found")
    alerts = json.loads(ALERTS_FILE.read_text())
    for a in alerts:
        if a["alert_id"] == alert_id:
            return a
    raise HTTPException(status_code=404, detail=f"Alert {alert_id} not found")


# ── CSV data endpoints ───────────────────────────────────────────────────────

def _filter_rows(rows: list[dict], filters: dict[str, str], limit: int) -> list[dict]:
    out = []
    for row in rows:
        if all(row.get(k, "").lower() == str(v).lower() for k, v in filters.items() if v):
            out.append(row)
            if len(out) >= limit:
                break
    return out


@app.get("/api/data/orders")
def data_orders(
    trader_id:  Optional[str] = Query(None),
    instrument: Optional[str] = Query(None),
    limit:      int           = Query(50, le=500),
) -> dict:
    rows = _read_csv("orders.csv")
    filters = {}
    if trader_id:  filters["trader_id"]  = trader_id
    if instrument: filters["instrument"] = instrument
    filtered = _filter_rows(rows, filters, limit)
    return {"rows": len(filtered), "status": "OK", "data": filtered}


@app.get("/api/data/trades")
def data_trades(
    trader_id:  Optional[str] = Query(None),
    instrument: Optional[str] = Query(None),
    limit:      int           = Query(50, le=500),
) -> dict:
    rows = _read_csv("trades.csv")
    filters = {}
    if trader_id:  filters["trader_id"]  = trader_id
    if instrument: filters["instrument"] = instrument
    filtered = _filter_rows(rows, filters, limit)
    return {"rows": len(filtered), "status": "OK", "data": filtered}


@app.get("/api/data/market")
def data_market(
    instrument: Optional[str] = Query(None),
    tenor:      Optional[str] = Query(None),
    limit:      int           = Query(100, le=500),
) -> dict:
    rows = _read_csv("market_data.csv")
    filters = {}
    if instrument: filters["instrument"] = instrument
    if tenor:      filters["tenor"]      = tenor
    filtered = _filter_rows(rows, filters, limit)
    return {"rows": len(filtered), "status": "OK", "data": filtered}


@app.get("/api/data/comms")
def data_comms(
    trader_id: Optional[str] = Query(None),
    limit:     int           = Query(50, le=500),
) -> dict:
    rows = _read_csv("comms.csv")
    filters = {}
    if trader_id: filters["trader_id"] = trader_id
    filtered = _filter_rows(rows, filters, limit)
    return {"rows": len(filtered), "status": "OK", "data": filtered}


# ── Node test endpoint ────────────────────────────────────────────────────────

class NodeTestPayload(BaseModel):
    endpoint: str
    method:   str = "GET"
    params:   dict[str, str] = {}
    headers:  dict[str, str] = {}
    body:     Optional[dict] = None


@app.post("/api/node/test")
def node_test(payload: NodeTestPayload) -> dict:
    """Execute a node's API call directly and return the result."""
    t0 = time.time()
    url = payload.endpoint.strip()

    # Append query params for GET
    if payload.method.upper() == "GET" and payload.params:
        qs = "&".join(f"{k}={v}" for k, v in payload.params.items() if v)
        url = f"{url}?{qs}" if "?" not in url else f"{url}&{qs}"

    try:
        hdrs = {"Content-Type": "application/json", **payload.headers}
        body = json.dumps(payload.body).encode() if payload.body else None
        req  = urllib.request.Request(url, data=body, headers=hdrs,
                                      method=payload.method.upper())
        with urllib.request.urlopen(req, timeout=10, context=_SSL_CTX) as resp:
            raw  = resp.read().decode()
            data = json.loads(raw)
            duration_ms = round((time.time() - t0) * 1000)
            rows = data.get("rows", len(data.get("data", [])) if isinstance(data.get("data"), list) else 1)
            return {
                "status":      "OK",
                "http_code":   resp.status,
                "rows":        rows,
                "duration_ms": duration_ms,
                "data":        data,
            }
    except urllib.error.HTTPError as e:
        return {"status": "HTTP_ERROR", "http_code": e.code,
                "error": e.read().decode()[:300], "duration_ms": round((time.time()-t0)*1000)}
    except Exception as exc:
        return {"status": "ERROR", "error": str(exc),
                "duration_ms": round((time.time()-t0)*1000)}


# ── Workflow execution ───────────────────────────────────────────────────────

class WorkflowPayload(BaseModel):
    nodes: list[dict]
    edges: list[dict]


@app.post("/api/workflow/execute")
def workflow_execute(payload: WorkflowPayload) -> StreamingResponse:
    if not API_KEY:
        raise HTTPException(status_code=503, detail="GOOGLE_API_KEY not configured")

    workflow = {"nodes": payload.nodes, "edges": payload.edges}

    def event_stream():
        for event in execute_workflow(workflow, API_KEY):
            yield f"data: {json.dumps(event)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
