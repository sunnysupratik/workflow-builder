#!/usr/bin/env bash
# ============================================================
#  dbSherpa — Workflow Builder
#  README.sh  —  all commands to set up and run the project
#
#  Project path: /Users/supratikdatta/workflow-builder
#  Frontend:     http://localhost:5174
#  Backend:      http://localhost:8001
#  API docs:     http://localhost:8001/docs
# ============================================================

# ── ONE-COMMAND LAUNCH (recommended) ────────────────────────
#
#   cd /Users/supratikdatta/workflow-builder
#   chmod +x start.sh && ./start.sh
#
# That script handles everything below automatically.
# Read on if you want to run components individually.

# ============================================================
#  STEP 1 — Clone / enter the project
# ============================================================

cd /Users/supratikdatta/workflow-builder

# ============================================================
#  STEP 2 — Backend setup  (FastAPI + Python)
# ============================================================

# 2a) Install Python dependencies
/usr/local/bin/python3 -m pip install -r backend/requirements.txt

# 2b) (Optional) Set up Gemini API key for AI Summary node
#     Without this key the AI node is skipped gracefully.
cat > backend/.env << 'EOF'
GEMINI_API_KEY=your_gemini_api_key_here
EOF

# 2c) Start the backend (port 8001, auto-reload on save)
cd /Users/supratikdatta/workflow-builder/backend
/usr/local/bin/python3 -m uvicorn main:app --host 0.0.0.0 --port 8001 --reload

# Backend endpoints:
#   GET  http://localhost:8001/api/health         → liveness check
#   GET  http://localhost:8001/api/node-types     → full node catalog
#   GET  http://localhost:8001/api/alerts         → 9 mixed alerts (FX FRO, FI Spoof, FI Wash)
#   POST http://localhost:8001/api/workflow/execute → SSE execution stream
#   GET  http://localhost:8001/files/<filename>   → download Excel / audit reports
#   GET  http://localhost:8001/docs               → Swagger UI

# ============================================================
#  STEP 3 — Frontend setup  (React + Vite + Tailwind v4)
# ============================================================

# 3a) Install Node dependencies
cd /Users/supratikdatta/workflow-builder/frontend
/usr/local/bin/npm install

# 3b) Start the dev server (port 5174, proxies /api → 8001)
/usr/local/bin/npm run dev

# 3c) (Optional) Production build
/usr/local/bin/npm run build
# Output: frontend/dist/  — serve with any static host

# ============================================================
#  STEP 4 — Verify everything is working
# ============================================================

# Health check
curl http://localhost:8001/api/health
# Expected: {"status":"ok"}

# Load alerts
curl http://localhost:8001/api/alerts | python3 -m json.tool | head -40

# Load node catalog
curl http://localhost:8001/api/node-types | python3 -m json.tool | head -20

# Run a quick workflow test (FRO-001 / SMITH_J / EUR/USD)
curl -s -X POST http://localhost:8001/api/workflow/execute \
  -H "Content-Type: application/json" \
  -d '{
    "nodes": [
      {"id":"t1","data":{"type":"trigger","config":{"alert_id":"FRO-001","trader_id":"SMITH_J","instrument":"EUR/USD","window_minutes":65}}},
      {"id":"c1","data":{"type":"order_collector","config":{}}},
      {"id":"a1","data":{"type":"order_lifecycle_analyser","config":{}}}
    ],
    "edges": [
      {"source":"t1","target":"c1"},
      {"source":"c1","target":"a1"}
    ]
  }' | head -20

# ============================================================
#  STEP 5 — Demo walkthrough (UI)
# ============================================================

# 1. Open http://localhost:5174 in your browser
# 2. Left sidebar shows "FX Alerts" tab (default)
#    - FRO-001 to FRO-005  (FX Front-Running)
#    - SPOOF-001, SPOOF-002 (FI Spoofing)
#    - WASH-001, WASH-002   (FI Wash Trading)
# 3. Click any FX FRO alert → auto-loads the FX Front-Running template
#    and pre-fills the trigger node with alert context
# 4. Click "Run Workflow" (toolbar)
# 5. Watch nodes execute left→right with live status rings
# 6. Results panel shows:
#    - Disposition (ESCALATE / HUMAN REVIEW / CLOSE)
#    - Flag count + indicator breakdown
#    - Order Lifecycle sentence
#    - Trade Metrics sentence
#    - AI Analyst Memo (if GEMINI_API_KEY set)
#    - Download links for Excel report + audit.json
# 7. Toggle light/dark mode with ☀️/🌙 button top-right

# ============================================================
#  STEP 6 — FX FRO alert data reference
# ============================================================

# All 5 FX FRO alerts use real CSV data from backend/data/
# Trader IDs and expected dispositions:
#
#  FRO-001  SMITH_J    EUR/USD   window=65m   → ESCALATE
#  FRO-002  CHEN_W     GBP/USD   window=90m   → ESCALATE
#  FRO-003  GARCIA_M   EUR/JPY   window=90m   → ESCALATE
#  FRO-004  PATEL_R    USD/CHF   window=60m   → CLOSE
#  FRO-005  WILSON_T   AUD/USD   window=60m   → CLOSE
#
# CSV files:
#   backend/data/orders.csv       — 33 rows, all 5 traders
#   backend/data/trades.csv       — 53 rows, all 5 traders
#   backend/data/comms.csv        — 19 rows (flagged keywords for ESCALATE traders)
#   backend/data/market_data.csv  — 37 rows

# ============================================================
#  STEP 7 — Project structure
# ============================================================

# /Users/supratikdatta/workflow-builder/
# ├── start.sh                    ← one-command launcher
# ├── README.sh                   ← this file
# ├── backend/
# │   ├── main.py                 ← FastAPI app, routes, SSE stream
# │   ├── executor.py             ← topological sort + node dispatch
# │   ├── node_catalog.py         ← node type definitions for API
# │   ├── data_loaders.py         ← CSV loaders (orders/trades/comms/market)
# │   ├── alerts.json             ← 9 mixed alerts (FX FRO + FI Spoof + FI Wash)
# │   ├── requirements.txt
# │   ├── .env                    ← GEMINI_API_KEY (not committed)
# │   ├── data/
# │   │   ├── orders.csv
# │   │   ├── trades.csv
# │   │   ├── comms.csv
# │   │   └── market_data.csv
# │   └── nodes/
# │       ├── __init__.py         ← dispatch() tries real node, falls back to mock
# │       ├── collectors.py       ← trigger, order/book/market/comms collectors
# │       ├── analysers.py        ← order_extractor, lifecycle, trade_metrics
# │       ├── filters.py          ← indicator_filter, routing_engine (merge passthrough)
# │       └── outputs.py          ← summary_builder, audit_record
# └── frontend/
#     ├── src/
#     │   ├── App.tsx             ← root, useTheme hook, dark/light toggle
#     │   ├── index.css           ← CSS vars for theming (--bg-panel, --brand, etc.)
#     │   ├── components/
#     │   │   ├── LeftSidebar.tsx      ← FX Alerts tab + Node Library tab
#     │   │   ├── WorkflowCanvas.tsx   ← ReactFlow canvas
#     │   │   ├── WorkflowToolbar.tsx  ← dbSherpa header, run button, theme toggle
#     │   │   ├── SurveillanceNode.tsx ← custom node renderer
#     │   │   ├── ExecutionLog.tsx     ← results panel (disposition, flags, memo)
#     │   │   └── PropertiesPanel.tsx  ← right panel (config/query/schema/output tabs)
#     │   ├── store/
#     │   │   └── workflowStore.ts     ← Zustand store (nodes, alerts, execution state)
#     │   └── templates/
#     │       └── index.ts             ← FX_FRO / FI_SPOOF / FI_WASH templates
#     └── vite.config.ts          ← port 5174, proxy /api → 8001

# ============================================================
#  TROUBLESHOOTING
# ============================================================

# Port already in use:
#   lsof -ti:8001 | xargs kill -9
#   lsof -ti:5174 | xargs kill -9

# Backend Python path issues:
#   /usr/local/bin/python3 -m uvicorn main:app --port 8001

# Frontend node binary (must be x86_64 on Apple Silicon):
#   arch -x86_64 /usr/local/bin/node ./node_modules/.bin/vite

# TypeScript check:
#   cd frontend
#   arch -x86_64 /usr/local/bin/node ./node_modules/.bin/tsc --noEmit

# Install pandas/openpyxl if missing:
#   /usr/local/bin/python3 -m pip install pandas openpyxl --quiet

echo "README.sh — reference only, not meant to be executed directly."
