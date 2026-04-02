# dbSherpa — Surveillance Workflow Builder

A **drag-and-drop visual workflow engine** for financial surveillance. Compose, execute, and inspect multi-step analysis pipelines — from raw data collection through to AI-written memos, Excel reports, and audit trails.

Built with **FastAPI + Server-Sent Events** (backend) and **React 19 + ReactFlow + Zustand** (frontend).

---

## Table of Contents

1. [Quick Start](#1-quick-start)
2. [Prerequisites](#2-prerequisites)
3. [Manual Setup](#3-manual-setup)
4. [Project Structure](#4-project-structure)
5. [Architecture Overview](#5-architecture-overview)
6. [Backend Reference](#6-backend-reference)
   - [API Endpoints](#api-endpoints)
   - [Execution Engine](#execution-engine)
   - [Node Module System](#node-module-system)
   - [Data Layer](#data-layer)
7. [Frontend Reference](#7-frontend-reference)
   - [State Management](#state-management)
   - [Component Map](#component-map)
   - [Theming System](#theming-system)
   - [Templates](#templates)
8. [Node Catalog](#8-node-catalog)
9. [Extending the System](#9-extending-the-system)
   - [Adding a New Node (Backend)](#adding-a-new-node-backend)
   - [Adding a New Node (Frontend)](#adding-a-new-node-frontend)
   - [Adding a New Workflow Template](#adding-a-new-workflow-template)
   - [Adding New Surveillance Data](#adding-new-surveillance-data)
10. [Alert System](#10-alert-system)
11. [SSE Event Protocol](#11-sse-event-protocol)
12. [Environment Variables](#12-environment-variables)
13. [Troubleshooting](#13-troubleshooting)
14. [Design Decisions](#14-design-decisions)

---

## 1. Quick Start

```bash
# Clone and enter the project
git clone <repo-url>
cd workflow-builder

# Copy environment file and set your Gemini API key
cp .env.example .env
# Edit .env: set GOOGLE_API_KEY=your_key_here

# One-command launch (installs deps on first run)
chmod +x start.sh
./start.sh
```

Open **http://localhost:5174** in your browser.

- Pick an alert from the **Alerts** tab in the left sidebar
- Click **Load into workflow** → the 21-node FX FRO canvas loads and auto-fits
- Click **Run Workflow** (top toolbar) → watch nodes execute in real time
- Results appear in the bottom panel: disposition badge, flag count, AI memo, download links

To stop both servers: **Ctrl+C**

---

## 2. Prerequisites

| Dependency | Minimum | Notes |
|---|---|---|
| Python | 3.9+ | Standard library + pip |
| Node.js | 18+ | Required for Vite/npm |
| npm | 9+ | Bundled with Node.js |
| Gemini API Key | — | Google AI Studio (free tier available). Without it the `ai_summary` node is skipped; all other nodes work. |

Check installed versions:
```bash
python3 --version   # 3.9.x or later
node --version      # v18.x or later
npm --version       # 9.x or later
```

Get a Gemini API key: https://aistudio.google.com/app/apikey

---

## 3. Manual Setup

### Backend

```bash
cd workflow-builder/backend

# Install Python dependencies
pip3 install -r requirements.txt

# Create .env (one directory up from backend/)
cat > ../.env << 'EOF'
GOOGLE_API_KEY=your_gemini_key_here
GEMINI_MODEL=gemini-2.5-flash
EOF

# Start the server (reload on file changes)
python3 -m uvicorn main:app --host 0.0.0.0 --port 8001 --reload
```

Verify:
```bash
curl http://localhost:8001/api/health
# {"status":"ok","api_key_set":true}
```

### Frontend

```bash
cd workflow-builder/frontend

# Install Node dependencies
npm install

# Start Vite dev server
npm run dev
```

Open **http://localhost:5174**

### Production Build

```bash
# Build frontend static files
cd frontend && npm run build
# Output: frontend/dist/ — deploy anywhere (nginx, Vercel, S3+CloudFront)

# Backend production run (no reload, multiple workers)
cd backend
uvicorn main:app --host 0.0.0.0 --port 8001 --workers 4
```

---

## 4. Project Structure

```
workflow-builder/
├── start.sh                    # One-command dev launcher (both servers)
├── .env                        # Secret keys (not committed)
├── .env.example                # Template for .env
│
├── backend/
│   ├── main.py                 # FastAPI app — all HTTP routes
│   ├── executor.py             # Workflow DAG executor + Excel builder
│   ├── node_catalog.py         # Node type definitions served to frontend
│   ├── data_loaders.py         # Schema-validated CSV loaders (LRU-cached)
│   ├── generate_alerts_data.py # Script to regenerate alerts.json
│   ├── alerts.json             # 9 sample alerts (FX + FI scenarios)
│   ├── requirements.txt
│   ├── data/
│   │   ├── orders.csv          # 33 rows: FX order records
│   │   ├── trades.csv          # 53 rows: FX trade executions
│   │   ├── comms.csv           # 19 rows: trader communications
│   │   └── market_data.csv     # 37 rows: OHLC + spread snapshots
│   └── nodes/
│       ├── __init__.py         # Dispatch registry: maps type → module
│       ├── collectors.py       # Trigger, collectors, extractors
│       ├── analysers.py        # Lifecycle + metrics analysers
│       ├── filters.py          # Data quality, indicator, routing filters
│       └── outputs.py          # Summary nodes + combined summary
│
├── frontend/
│   ├── vite.config.ts          # Vite config: port 5174, proxy → 8001
│   ├── index.html
│   └── src/
│       ├── main.tsx            # React entry point
│       ├── App.tsx             # Root layout, theme hook, panel resize
│       ├── index.css           # CSS custom properties (design tokens)
│       ├── data/
│       │   └── nodeTypes.ts    # Node metadata for UI (schema, templates)
│       ├── store/
│       │   └── workflowStore.ts # Zustand store: all app state
│       ├── templates/
│       │   └── index.ts        # Pre-built workflow templates
│       └── components/
│           ├── WorkflowToolbar.tsx
│           ├── LeftSidebar.tsx
│           ├── WorkflowCanvas.tsx
│           ├── PropertiesPanel.tsx
│           ├── ExecutionLog.tsx
│           └── nodes/
│               └── SurveillanceNode.tsx
│
└── results/                    # Generated Excel reports + audit JSON
```

---

## 5. Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                    Browser (port 5174)                   │
│                                                          │
│  LeftSidebar       WorkflowCanvas       PropertiesPanel  │
│  (Alerts +         (ReactFlow DAG)      (Config/Schema)  │
│   Node Library)                                          │
│                                                          │
│              ExecutionLog (bottom panel)                 │
│              Results: disposition / flags /              │
│              AI memo / Excel download                    │
│                                                          │
│  Zustand store ──── all state (nodes, edges,             │
│                      execution, alerts, history)         │
└────────────────────────┬────────────────────────────────┘
                         │ HTTP + SSE  (/api/*)
                         │
┌────────────────────────▼────────────────────────────────┐
│                   FastAPI (port 8001)                    │
│                                                          │
│  POST /api/workflow/execute                              │
│    │                                                     │
│    ▼ executor.py                                         │
│    1. Topological sort of DAG                            │
│    2. For each node (in order):                          │
│       a. Collect outputs from all upstream nodes         │
│       b. Try nodes/ dispatch (real implementation)       │
│       c. Fallback to mock output                         │
│       d. Yield SSE event: node_start / node_complete     │
│    3. Yield workflow_done with disposition               │
│                                                          │
│  nodes/                                                  │
│    collectors.py  →  CSV data loading + extraction       │
│    analysers.py   →  metrics computation                 │
│    filters.py     →  flag scoring + routing              │
│    outputs.py     →  summaries + AI memo + Excel         │
│                                                          │
│  data/  (CSV files — orders, trades, market, comms)      │
└─────────────────────────────────────────────────────────┘
```

### Data Flow Through a Workflow

1. **Trigger** node emits `{alert_id, trader_id, instrument, window_minutes}`
2. **Collector** nodes read CSVs filtered by trigger context, emit raw records
3. **Extractor** nodes normalize and label collector output (pass-through with light transforms)
4. **Data Quality Filter** validates row counts, gates downstream analysers
5. **Analyser** nodes compute metrics (`fill_rate`, `before/during/after` trade counts, etc.)
6. **Indicator Filter** scores flags, emits `{flags: {flag_name: bool}, flag_count: N}`
7. **Routing Engine** determines disposition (`ESCALATE / HUMAN REVIEW / CLOSE`) based on flag count
8. **Summary nodes** narrate each data domain into human-readable sentences
9. **AI Summary** calls Gemini with all context → structured investigation memo
10. **Excel Builder** writes `.xlsx` with Orders / Book / Summary tabs
11. **Audit Record** writes `.json` audit trail

**Key design rule**: every filter/routing node merges all upstream inputs before adding its own keys. This ensures all data flows transparently to downstream nodes regardless of DAG depth.

---

## 6. Backend Reference

### API Endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/health` | Liveness check. Returns `{status, api_key_set}` |
| `GET` | `/api/node-types` | Full node catalog + category metadata |
| `POST` | `/api/workflow/execute` | Execute a workflow. Body: `{nodes, edges}`. Returns SSE stream |
| `GET` | `/api/alerts` | List all 9 sample alerts |
| `GET` | `/api/alerts/{alert_id}` | Single alert by ID |
| `GET` | `/api/data/orders` | Orders CSV with filters: `?trader_id=&instrument=&limit=` |
| `GET` | `/api/data/trades` | Trades CSV with filters: `?trader_id=&instrument=&limit=` |
| `GET` | `/api/data/market` | Market data: `?instrument=&tenor=&limit=` |
| `GET` | `/api/data/comms` | Communications: `?trader_id=&limit=` |
| `POST` | `/api/node/test` | Test a node's HTTP config directly. Body: `{endpoint, method, params, headers, body}` |
| `GET` | `/files/{filename}` | Download generated Excel/JSON from `results/` |

**Interactive API docs**: http://localhost:8001/docs (Swagger UI, auto-generated by FastAPI)

### Execution Engine

`executor.py` orchestrates the workflow:

```python
def execute_workflow(workflow: dict, api_key: str) -> Generator[Event]:
    nodes = workflow["nodes"]
    edges = workflow["edges"]

    sorted_nodes = _topological_sort(nodes, edges)
    outputs: dict[str, dict] = {}  # node_id → output dict

    for node in sorted_nodes:
        node_id   = node["id"]
        node_type = node["data"]["type"]
        config    = node["data"].get("config", {})

        # Collect outputs from ALL upstream nodes as inputs
        upstream_ids = [e["source"] for e in edges if e["target"] == node_id]
        inputs = {uid: outputs[uid] for uid in upstream_ids if uid in outputs}

        yield {"type": "node_start", "node_id": node_id, "label": label}

        # 1. Try real implementation
        result = _node_dispatch(node_type, config, inputs)

        # 2. Special built-in handlers (ai_summary, excel_builder, audit_record, http_request)
        if result is None:
            result = _handle_builtin(node_type, config, inputs, api_key, context)

        # 3. Mock fallback
        if result is None:
            result = _mock_node_output(node_type, config, inputs)

        outputs[node_id] = result
        yield {"type": "node_complete", "node_id": node_id, "output": result, "inputs_snapshot": inputs}

    yield {"type": "workflow_done", "disposition": disposition, "flag_count": flags}
```

The topological sort is a DFS-based Kahn's algorithm that ensures each node runs only after all its dependencies have completed.

### Node Module System

`nodes/__init__.py` auto-registers all node types at import time:

```python
_MODULES = [collectors, analysers, filters, outputs]
_REGISTRY: dict[str, module] = {}

for mod in _MODULES:
    for node_type in mod.CATALOG:
        _REGISTRY[node_type] = mod   # later module wins on conflict

def dispatch(node_type, config, inputs) -> dict | None:
    mod = _REGISTRY.get(node_type)
    return mod.run(node_type, config, inputs) if mod else None
```

Each module exposes:
- `CATALOG: list[str]` — node type strings it handles
- `run(node_type: str, config: dict, inputs: dict) -> dict` — dispatcher

**Registration order**: `collectors → analysers → filters → outputs`. If two modules list the same type, the later one wins.

The `inputs` dict passed to every node is `{upstream_node_id: upstream_output_dict}`. The helper pattern used throughout:

```python
def _ctx(config, inputs, key, fallback=None):
    """Pull a value from any upstream output first, then config, then fallback."""
    for payload in inputs.values():
        if isinstance(payload, dict) and key in payload:
            return payload[key]
    return config.get(key, fallback)
```

This lets context (trader_id, instrument, window_minutes) flow from trigger → collectors → analysers without explicit edge mapping for every parameter.

### Data Layer

`data_loaders.py` provides LRU-cached, schema-validated DataFrame loaders:

```python
load_orders(fname="orders.csv")       → pd.DataFrame
load_trades(fname="trades.csv")       → pd.DataFrame
load_market_data(fname="market_data.csv") → pd.DataFrame
load_comms(fname="comms.csv")         → pd.DataFrame
```

Schemas enforce column types; missing columns are added as empty strings; numeric columns coerce to float with NaN→0. Results are cached by `(path, schema_tuple)` so repeated calls within a workflow execution cost nothing.

**CSV schemas**:

| File | Key Columns |
|---|---|
| `orders.csv` | `order_id, entity_id, symbol, side, order_type, quantity, price, timestamp, status, counterparty, session` |
| `trades.csv` | `trade_id, entity_id, symbol, side, quantity, price, timestamp, counterparty, trade_type, session` |
| `market_data.csv` | `symbol, timestamp, bid, ask, mid, volume, spread_bps` |
| `comms.csv` | `comm_id, entity_id, timestamp, channel, content, participants` |

---

## 7. Frontend Reference

### State Management

`src/store/workflowStore.ts` — single Zustand store for all app state.

```typescript
// Key state slices
nodes: Node[]                           // ReactFlow nodes on canvas
edges: Edge[]                           // ReactFlow edges on canvas
selectedNodeId: string | null           // currently selected node
nodeCatalog: NodeTypeDef[]              // loaded from /api/node-types
alerts: AlertDef[]                      // loaded from /api/alerts
activeAlertId: string | null

// Execution state (reset on each run)
isRunning: boolean
nodeStatuses: Record<nodeId, 'idle'|'running'|'done'|'error'>
nodeOutputs:  Record<nodeId, dict>
nodeInputs:   Record<nodeId, dict>      // inputs_snapshot per node
executionLog: LogEntry[]

// Result state (populated as nodes complete)
disposition:    string | null           // 'ESCALATE' | 'HUMAN REVIEW' | 'CLOSE'
flagCount:      number | null
indicatorFlags: Record<string, bool> | null
summaryOutput:  SummaryOutput | null    // per-domain sentences
aiMemo:         {memo, defensibility} | null
excelUrl:       string | null
auditUrl:       string | null
runHistory:     RunHistoryEntry[]       // persisted to localStorage
```

Key actions:
```typescript
loadNodeCatalog()          // GET /api/node-types → merges with local nodeTypes.ts
loadAlerts()               // GET /api/alerts
loadAlert(alertId)         // pre-populates trigger node config from alert
loadTemplate(nodes, edges) // replace canvas with template
loadRun(id)                // restore results from localStorage history
resetExecution()           // clear all execution state before a run
setSummaryOutput(partial)  // merges (not replaces) into summaryOutput
```

### Component Map

```
App.tsx
├── WorkflowToolbar          Header: Run button, theme toggle, template picker, history
├── LeftSidebar              Left panel (resizable)
│   ├── "Alerts" tab         Alert cards → Load into workflow
│   └── "Node Library" tab   Draggable node tiles by category
├── ReactFlowProvider
│   └── WorkflowCanvas       Canvas: drag-drop, connect, delete nodes
├── PropertiesPanel          Right panel (resizable)
│   ├── Config tab           Form fields from node's config[]
│   ├── Query & API tab      Endpoint + params + live test button
│   ├── Data Flow tab        Upstream inputs viewer
│   ├── Schema tab           Input/output schema tables
│   └── Output tab           Last execution output (raw JSON tree)
└── ExecutionLog             Bottom panel (resizable)
    ├── Log tab              Node-by-node execution timeline
    └── Results tab          4 draggable+resizable section cards:
        ├── Flags            Indicator flags grid
        ├── Summary          Per-domain sentences + combined
        ├── AI Memo          Full Gemini investigation memo
        └── Downloads        Excel + audit links + disposition badge
```

### Theming System

All colours are CSS custom properties defined in `src/index.css`. Both light and dark modes are supported; the active mode is toggled by adding/removing the `dark` class on `<html>`.

```css
/* Light mode (default) */
:root {
  --bg-app:      #f8fafc;
  --bg-panel:    #ffffff;
  --bg-sidebar:  #f1f5f9;
  --bg-canvas:   #f1f5f9;
  --bg-input:    #f8fafc;
  --bg-hover:    #e2e8f0;
  --border:      #e2e8f0;
  --border-md:   #cbd5e1;
  --text-1:      #0f172a;    /* primary */
  --text-2:      #475569;    /* secondary */
  --text-3:      #94a3b8;    /* muted */
  --brand:       #2563eb;
  --brand-light: #eff6ff;
}

/* Dark mode — applied when <html class="dark"> */
.dark {
  --bg-app:      #0b1120;
  --bg-panel:    #111827;
  /* ... */
  --brand:       #3b82f6;
}
```

**Rule**: never use Tailwind colour classes (`bg-slate-900`, `text-gray-400`) directly in components. Always use `style={{ color: 'var(--text-1)' }}` or reference the token in a `style={}` prop. This ensures both themes work without duplication.

Node category colours are defined in `nodeTypes.ts`:
```typescript
const CATEGORY_META = {
  trigger:   { colour: '#f97316' },  // orange
  collector: { colour: '#3b82f6' },  // blue
  extractor: { colour: '#8b5cf6' },  // purple
  analyser:  { colour: '#14b8a6' },  // teal
  filter:    { colour: '#f59e0b' },  // amber
  output:    { colour: '#64748b' },  // slate
  utility:   { colour: '#10b981' },  // green
}
```

### Templates

`src/templates/index.ts` exports pre-built node/edge arrays:

```typescript
export const FX_FRO_TEMPLATE   // 21 nodes — FX Front-Running
export const FI_SPOOF_TEMPLATE // 20 nodes — FI Spoofing
export const FI_WASH_TEMPLATE  // 16 nodes — FI Wash Trading

export const TEMPLATES = {
  fx_fro:   { label: 'FX Front-Running',  template: FX_FRO_TEMPLATE,  colour: '#f97316' },
  fi_spoof: { label: 'FI Spoofing',        template: FI_SPOOF_TEMPLATE, colour: '#3b82f6' },
  fi_wash:  { label: 'FI Wash Trading',    template: FI_WASH_TEMPLATE,  colour: '#8b5cf6' },
}
```

Template helpers:
```typescript
function n(id, type, label, category, colour, x, y, config = {}): WFNode
function e(id, src, tgt): WFEdge
```

---

## 8. Node Catalog

The system currently has **44 node types** across 7 categories. The frontend loads the catalog from `/api/node-types` on startup; local `nodeTypes.ts` provides TypeScript extras (schemas, query templates).

### Categories and Types

**Trigger (1)**
| Type | Description |
|---|---|
| `trigger` | Alert entry point. Emits `alert_id`, `trader_id`, `instrument`, `window_minutes` |

**Collectors (6)**
| Type | Reads From | Emits |
|---|---|---|
| `order_collector` | `orders.csv` | `{orders[], trader_id, instrument, rows}` |
| `book_collector` | `trades.csv` | `{trades[], trader_id, instrument, rows}` |
| `market_collector` | `market_data.csv` | `{snapshots[], instrument, rows}` |
| `comms_collector` | `comms.csv` | `{comms[], flagged_comms, flagged_samples[], rows}` |
| `fi_auction_collector` | mock | Auction calendar data |
| `counterparty_collector` | mock | Counterparty relationship data |

**Extractors (6)**
| Type | Description |
|---|---|
| `order_extractor` | Labels orders OWN/CLIENT; passes through from order_collector |
| `book_extractor` | Passes trade records through from book_collector |
| `market_extractor` | Passes snapshots through from market_collector |
| `fi_order_extractor` | FI-specific order extraction |
| `fi_execution_extractor` | FI execution records |
| `wash_trade_extractor` | Wash trade pair identification |

**Analysers (11)**
| Type | Key Output Fields |
|---|---|
| `order_lifecycle_analyser` | `initial_qty`, `total_filled`, `fill_rate`, `duration`, `order_count`, `status` |
| `trade_metrics_analyser` | `before_count`, `during_count`, `after_count` |
| `fi_otr_analyser` | `otr_per_tenor`, `overall_otr_dv01_normalised` |
| `fi_cancel_latency_analyser` | `latency_ms`, `sample_size` |
| `fi_yield_displacement_analyser` | `pre_yield`, `peak_yield`, `displacement_bps`, `direction` |
| `fi_book_imbalance_analyser` | `imbalance`, `dominant_side` |
| `fi_directional_reversal_analyser` | `reversal: bool` |
| `fi_auction_analyser` | `auction_imminent`, `minutes_to_auction` |
| `wash_pair_detector` | `pair_count`, `avg_quantity_match`, `avg_price_match` |
| `volume_inflation_analyser` | `total_wash_volume`, `wash_volume_pct` |
| `price_marking_analyser` | `near_eod`, `near_fixing` |

**Filters (3)**
| Type | Description |
|---|---|
| `data_quality_filter` | Validates row counts; emits `dqf_orders_valid`, `dqf_trades_valid`; merges all upstream data through |
| `indicator_filter` | Scores flags from analysers; emits `{flags: {name: bool}, flag_count: N}` + all upstream data |
| `routing_engine` | Maps flag_count → disposition (`ESCALATE/HUMAN REVIEW/CLOSE`); emits `{disposition, flag_count}` + all upstream data |

**Outputs (9)**
| Type | Key Output Fields |
|---|---|
| `order_summary` | `order_summary`, `order_lifecycle_sentence` |
| `trade_summary` | `trade_summary`, `trade_metrics_sentence` |
| `market_summary` | `market_summary` |
| `comms_summary` | `comms_summary` |
| `combined_summary` | `combined_summary` (all 4 summaries + disposition prefix) |
| `summary_builder` | Legacy single-node summary (backward compat) |
| `ai_summary` | `memo`, `defensibility` (calls Gemini) |
| `excel_builder` | `excel_url`, `filename` (writes `results/*.xlsx`) |
| `audit_record` | `audit_path` (writes `results/*_audit.json`) |

**Utility (1)**
| Type | Description |
|---|---|
| `http_request` | Arbitrary HTTP GET/POST. Config: `endpoint`, `method`, `params`, `headers`, `body_template` |

---

## 9. Extending the System

### Adding a New Node (Backend)

A node is two things: a catalog entry (metadata) and a runtime implementation.

**Step 1 — Add the catalog entry** in `backend/node_catalog.py`:

```python
# In the appropriate section of NODE_CATALOG:
{
    "type": "my_new_analyser",
    "label": "My New Analyser",
    "category": "analyser",           # trigger|collector|extractor|analyser|filter|output|utility
    "colour": "#14b8a6",              # use category colour from CATEGORY_META
    "description": "What this node does in one sentence.",
    "inputs":  ["upstream_data"],     # semantic port labels (display only)
    "outputs": ["my_result"],
    "config": [
        {
            "key":     "threshold",
            "label":   "Alert Threshold",
            "type":    "number",      # text | number | select
            "default": 5,
            "options": None,          # only for select type
        }
    ],
},
```

**Step 2 — Add the implementation** in the appropriate `nodes/*.py` file:

```python
# In backend/nodes/analysers.py:

# 1. Add to CATALOG list
CATALOG = [
    "order_extractor",
    "book_extractor",
    "order_lifecycle_analyser",
    "trade_metrics_analyser",
    "my_new_analyser",     # <-- add here
]

# 2. Add to run() dispatcher
def run(node_type: str, config: dict, inputs: dict) -> dict:
    if node_type == "order_extractor":
        return _run_order_extractor(config, inputs)
    # ... existing cases ...
    if node_type == "my_new_analyser":
        return _run_my_new_analyser(config, inputs)
    return {"status": "OK"}

# 3. Write the implementation
def _run_my_new_analyser(config: dict, inputs: dict) -> dict:
    # Pull context from upstream (trigger config flows through automatically)
    trader_id  = _ctx(config, inputs, "trader_id",  "UNKNOWN")
    instrument = _ctx(config, inputs, "instrument", "EUR/USD")
    threshold  = int(config.get("threshold", 5))

    # Access data from upstream nodes
    orders = []
    for payload in inputs.values():
        if isinstance(payload, dict) and "orders" in payload:
            orders = payload["orders"]
            break

    # Compute your metric
    result_value = len([o for o in orders if float(o.get("quantity", 0)) > threshold])

    return {
        "status":        "OK",
        "my_metric":     result_value,
        "trader_id":     trader_id,
        "instrument":    instrument,
    }
```

That's it. The registry auto-discovers it on next server start. No other files need changing for the backend.

**If it's a filter/routing node**, always merge all upstream inputs before adding your own keys:

```python
def _run_my_filter(config: dict, inputs: dict) -> dict:
    merged: dict = {}
    for payload in inputs.values():
        if isinstance(payload, dict):
            merged.update(payload)   # pass all upstream data through
    # Add your own keys
    merged["my_flag"] = True
    merged["my_score"] = 42
    return merged
```

### Adding a New Node (Frontend)

The frontend loads the catalog from the API at startup, so the new node will automatically appear in the Node Library sidebar and be draggable onto the canvas.

To add TypeScript metadata (input/output schemas, SQL query template), edit `frontend/src/data/nodeTypes.ts`:

```typescript
// Add to NODE_TYPE_DEFS array:
{
  type:     'my_new_analyser',
  label:    'My New Analyser',
  category: 'analyser',
  colour:   '#14b8a6',
  description: 'What this node does.',
  inputs:   ['upstream_data'],
  outputs:  ['my_result'],
  config: [
    { key: 'threshold', label: 'Alert Threshold', type: 'number', default: 5 },
  ],
  inputSchema: [
    { name: 'orders',     type: 'array',  description: 'Order records from extractor', required: true },
    { name: 'trader_id',  type: 'string', description: 'Trader identifier' },
    { name: 'instrument', type: 'string', description: 'FX pair or instrument code' },
  ],
  outputSchema: [
    { name: 'my_metric', type: 'number', description: 'Count of orders above threshold', required: true },
    { name: 'status',    type: 'string', description: 'OK or error code' },
  ],
  queryTemplate: `
SELECT COUNT(*) AS my_metric
FROM orders
WHERE entity_id = '{{trader_id}}'
  AND symbol    = '{{instrument}}'
  AND quantity  > {{threshold}}
  `,
},
```

The PropertiesPanel's **Schema** tab and **Query & API** tab auto-render from these definitions.

### Adding a New Workflow Template

Edit `frontend/src/templates/index.ts`:

```typescript
// Helper functions (already defined in the file):
// n(id, type, label, category, colour, x, y, config) → WFNode
// e(id, sourceId, targetId) → WFEdge

export const MY_SCENARIO_TEMPLATE: { nodes: WFNode[]; edges: WFEdge[] } = {
  nodes: [
    n('t1', 'trigger', 'Alert Trigger', 'trigger', '#f97316', 440, 20, {
      alert_type: 'my_scenario',
      alert_id:   'MY-001',
      trader_id:  'TRADER_001',
      instrument: 'EUR/USD',
    }),
    n('c1', 'order_collector', 'Order Collector', 'collector', '#3b82f6', 60, 160),
    // ... more nodes
  ],
  edges: [
    e('e-t1-c1', 't1', 'c1'),
    // ... more edges
  ],
};

// Register it:
export const TEMPLATES = {
  fx_fro:      { label: 'FX Front-Running', template: FX_FRO_TEMPLATE,        colour: '#f97316' },
  fi_spoof:    { label: 'FI Spoofing',       template: FI_SPOOF_TEMPLATE,       colour: '#3b82f6' },
  fi_wash:     { label: 'FI Wash Trading',   template: FI_WASH_TEMPLATE,        colour: '#8b5cf6' },
  my_scenario: { label: 'My Scenario',        template: MY_SCENARIO_TEMPLATE,    colour: '#14b8a6' },
};
```

Also register the scenario in `LeftSidebar.tsx` so that clicking "Load into workflow" on an alert of your type automatically loads the right template:

```typescript
const SCENARIO_TEMPLATE: Record<string, keyof typeof TEMPLATES> = {
  fx_front_running: 'fx_fro',
  fi_spoofing:      'fi_spoof',
  fi_wash_trading:  'fi_wash',
  my_scenario:      'my_scenario',  // <-- add this
};
```

### Adding New Surveillance Data

1. Place the CSV file in `backend/data/`
2. Add a schema + loader in `data_loaders.py`:
   ```python
   MY_SCHEMA = { "col1": str, "col2": float, ... }

   def load_my_data(fname: str = "my_data.csv") -> pd.DataFrame:
       return _load_csv(str(_DATA_DIR / fname), tuple(MY_SCHEMA.items()))
   ```
3. Use it in a collector node:
   ```python
   from data_loaders import load_my_data
   df = load_my_data()
   ```
4. Add a `GET /api/data/my-data` endpoint in `main.py` if you want the Query & API tab to be able to test it live.

---

## 10. Alert System

Alerts are loaded from `backend/alerts.json` and served at `/api/alerts`.

**Alert schema**:
```jsonc
{
  "alert_id":             "FRO-001",
  "alert_type":           "fx_front_running",    // maps to a template key
  "scenario_label":       "FX Front-Running",
  "trader_id":            "SMITH_J",
  "trader_name":          "James Smith",
  "desk":                 "FX Prop",
  "instrument":           "EUR/USD",
  "book":                 "EURUSD_PROP",
  "start_time":           "2024-01-15T09:00:00Z",
  "end_time":             "2024-01-15T10:05:00Z",
  "window_minutes":       65,
  "severity":             "HIGH",                // HIGH | LOW
  "flag_count":           5,
  "description":          "Proprietary trading ahead of client order...",
  "expected_disposition": "ESCALATE",            // ESCALATE | HUMAN REVIEW | CLOSE
  "payload": {
    "initial_qty": 10000000,
    "fill_rate":   0.9
  }
}
```

**Current alerts** (9 total):
| ID | Trader | Instrument | Expected |
|---|---|---|---|
| FRO-001 | SMITH_J | EUR/USD | ESCALATE |
| FRO-002 | CHEN_W | GBP/USD | ESCALATE |
| FRO-003 | GARCIA_M | EUR/JPY | ESCALATE |
| FRO-004 | PATEL_R | USD/CHF | CLOSE |
| FRO-005 | WILSON_T | AUD/USD | CLOSE |
| SPOOF-001 | TRADER_002 | UST 10yr | ESCALATE |
| SPOOF-002 | TRADER_007 | UST 5yr | HUMAN REVIEW |
| WASH-001 | TRADER_003 | UST 5yr | ESCALATE |
| WASH-002 | TRADER_008 | UST 2yr | HUMAN REVIEW |

To regenerate alert data with different parameters:
```bash
cd backend && python3 generate_alerts_data.py
```

---

## 11. SSE Event Protocol

The workflow execution endpoint (`POST /api/workflow/execute`) returns a `text/event-stream` response. Each SSE message has the form `data: <json>\n\n`.

**Event types**:

```typescript
// Node started executing
{ type: "node_start", node_id: string, label: string }

// Node completed successfully
{
  type:            "node_complete",
  node_id:         string,
  label:           string,
  output:          Record<string, unknown>,   // the node's return value
  inputs_snapshot: Record<string, unknown>,   // what this node received as inputs
}

// Node failed
{ type: "node_error", node_id: string, label: string, error: string }

// Workflow finished
{
  type:        "workflow_done",
  disposition: "ESCALATE" | "HUMAN REVIEW" | "CLOSE",
  flag_count:  number,
}

// Stream terminator (not JSON)
"[DONE]"
```

**Consuming in JavaScript**:
```javascript
const res = await fetch('/api/workflow/execute', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ nodes, edges }),
});

const reader = res.body.getReader();
const decoder = new TextDecoder();
let buffer = '';

while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  const lines = buffer.split('\n');
  buffer = lines.pop() ?? '';
  for (const line of lines) {
    if (!line.startsWith('data: ')) continue;
    const raw = line.slice(6).trim();
    if (raw === '[DONE]') break;
    const event = JSON.parse(raw);
    // handle event.type
  }
}
```

---

## 12. Environment Variables

The `.env` file lives at the **project root** (`workflow-builder/.env`). The backend reads it at startup via `python-dotenv`.

| Variable | Required | Default | Description |
|---|---|---|---|
| `GOOGLE_API_KEY` | Yes (for AI Summary) | `""` | Google Gemini API key. Without it, `ai_summary` node raises HTTP 503. All other nodes work without it. |
| `GEMINI_MODEL` | No | `gemini-2.5-flash` | Gemini model name. `gemini-2.5-flash` is fast and cheap. Use `gemini-2.0-pro` for higher quality. |

Get a free API key: https://aistudio.google.com/app/apikey

Example `.env`:
```
GOOGLE_API_KEY=AIzaSy...your_key_here
GEMINI_MODEL=gemini-2.5-flash
```

---

## 13. Troubleshooting

### Backend won't start

```
ModuleNotFoundError: No module named 'uvicorn'
```
The system Python (`/usr/bin/python3`) doesn't have packages installed. Use the Python that has pip:
```bash
python3 -m pip install -r backend/requirements.txt
# Or if using a venv:
python3 -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt
```

### Frontend can't connect to backend

The Vite dev proxy forwards `/api/*` and `/files/*` to `localhost:8001`. If the backend is running on a different port, edit `frontend/vite.config.ts`:
```typescript
proxy: {
  '/api':   'http://localhost:YOUR_PORT',
  '/files': 'http://localhost:YOUR_PORT',
}
```

### "GOOGLE_API_KEY not configured" when running a workflow

The backend checks `API_KEY` at startup. Ensure your `.env` is in the **project root** (`workflow-builder/.env`), not inside `backend/`. The loader uses `Path(__file__).parent.parent / ".env"` (one level up from `backend/`).

### Port already in use

```bash
# Kill whatever is on port 8001
lsof -ti:8001 | xargs kill -9
# Kill whatever is on port 5174
lsof -ti:5174 | xargs kill -9
```

### Canvas renders empty after loading a template

This was fixed by ensuring `WorkflowCanvas` root div uses `w-full h-full` (not `flex-1`) and that its parent div in `App.tsx` has `flex flex-col`. After template load, `fitView()` is called automatically via a `useEffect` that fires when node count transitions from 0 to >0.

### Node Library shows 0 nodes

The sidebar falls back to local `nodeTypes.ts` if the API call fails. Check:
```bash
curl http://localhost:8001/api/node-types
```

### Execution log shows no data for a node

Check that the node type string in the template matches exactly what's in `node_catalog.py`. The matching is case-sensitive. The executor falls back to mock output silently for unknown types.

### "No market data available" in Market Summary

The `market_extractor` node passes through `snapshots` from `market_collector`. Ensure there's an edge `market_collector → market_extractor → market_summary`. If there are no rows in `market_data.csv` matching the instrument, the message is accurate.

---

## 14. Design Decisions

**Why SSE instead of WebSockets?**
SSE is simpler (standard HTTP, works through proxies, browser-native `EventSource` API). It's unidirectional, which is all we need for streaming execution results to the browser. WebSockets would add complexity for no benefit here.

**Why Zustand instead of Redux/Context?**
Zustand is minimal boilerplate, has no Provider wrapping required, and supports direct store reads outside of React (useful for the `handleEvent` callback in `App.tsx` which is called from async fetch code).

**Why CSS variables instead of Tailwind dark mode classes?**
Tailwind v4 supports CSS variables natively. Using `var(--text-1)` everywhere means: (1) theme changes happen in one place, (2) no class duplication between light/dark variants, (3) third-party components (ReactFlow) can be themed without Tailwind class injection.

**Why does every filter node merge upstream inputs?**
Filter nodes sit between analysers and outputs. If they only emitted their own keys, downstream output nodes (which need `orders`, `trades`, `initial_qty`, etc.) would lose data unless every source node had an explicit edge to every output node. Merging makes filters transparent data buses, keeping the DAG readable.

**Why do summary nodes emit both domain-specific and legacy keys?**
`order_summary` emits both `order_summary` (new) and `order_lifecycle_sentence` (legacy). This means `combined_summary`, `summary_builder`, and `ExecutionLog.tsx` all continue working without migration when new summary node types are added.

**Mock fallback in the executor**
Node types listed in `node_catalog.py` but not implemented in `nodes/` automatically fall back to realistic mock output. This lets you define a node in the catalog (so it appears in the UI and can be placed on canvas) while the real implementation is still being built. The mock shapes come from `_mock_node_output()` in `executor.py`.
