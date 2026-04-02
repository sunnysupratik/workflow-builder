#!/usr/bin/env bash
# ============================================================
#  dbSherpa — Workflow Builder  |  start.sh
#  Project path: /Users/supratikdatta/workflow-builder
#
#  Starts:
#    • FastAPI backend   →  http://localhost:8001
#    • Vite/React frontend →  http://localhost:5174
#
#  Usage:
#    chmod +x start.sh
#    ./start.sh
#
#  Stop: Ctrl+C  (kills both processes)
# ============================================================

set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"

# Resolve python3/npm/node — try common locations in order
_find_bin() {
  for p in "$@"; do [ -x "$p" ] && echo "$p" && return; done
  command -v "${1##*/}" 2>/dev/null || echo ""
}

PYTHON=$(_find_bin /usr/local/bin/python3 /opt/homebrew/bin/python3 /usr/bin/python3)
NPM=$(_find_bin    /usr/local/bin/npm     /opt/homebrew/bin/npm     /usr/bin/npm)
NODE=$(_find_bin   /usr/local/bin/node    /opt/homebrew/bin/node    /usr/bin/node)

# ── colour helpers ───────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
BLUE='\033[0;34m'; CYAN='\033[0;36m'; BOLD='\033[1m'; NC='\033[0m'

log()  { echo -e "${CYAN}[dbSherpa]${NC} $*"; }
ok()   { echo -e "${GREEN}[  OK  ]${NC} $*"; }
warn() { echo -e "${YELLOW}[ WARN ]${NC} $*"; }
fail() { echo -e "${RED}[ FAIL ]${NC} $*"; exit 1; }

echo ""
echo -e "${BOLD}${BLUE}╔══════════════════════════════════════════════╗${NC}"
echo -e "${BOLD}${BLUE}║        dbSherpa  Workflow Builder            ║${NC}"
echo -e "${BOLD}${BLUE}╚══════════════════════════════════════════════╝${NC}"
echo ""

# ── pre-flight checks ────────────────────────────────────────
log "Checking dependencies..."

[ -x "$PYTHON" ] || fail "Python3 not found at $PYTHON"
[ -x "$NPM"    ] || fail "npm not found at $NPM"
[ -x "$NODE"   ] || fail "node not found at $NODE"

ok "Python  → $($PYTHON --version)"
ok "Node    → $($NODE   --version)"
ok "npm     → $($NPM    --version)"

# ── check .env ───────────────────────────────────────────────
if [ ! -f "$ROOT/backend/.env" ]; then
  warn "No .env found in $ROOT/backend/"
  warn "AI Summary (Gemini) will be skipped — other nodes work fine."
  warn "To enable AI: create $ROOT/backend/.env with:"
  warn "  GEMINI_API_KEY=your_key_here"
else
  ok ".env found"
fi

# ── install backend deps if needed ──────────────────────────
if ! $PYTHON -c "import uvicorn" 2>/dev/null; then
  log "Installing Python dependencies..."
  $PYTHON -m pip install -r "$ROOT/backend/requirements.txt" --quiet
  ok "Backend deps installed"
else
  ok "Backend deps already installed"
fi

# ── install frontend deps if needed ─────────────────────────
if [ ! -d "$ROOT/frontend/node_modules" ]; then
  log "Installing Node dependencies (first run — may take a minute)..."
  (cd "$ROOT/frontend" && $NPM install --silent)
  ok "Frontend deps installed"
else
  ok "Frontend deps already installed"
fi

# ── start backend ────────────────────────────────────────────
log "Starting backend on http://localhost:8001 ..."
(cd "$ROOT/backend" && $PYTHON -m uvicorn main:app \
  --host 0.0.0.0 --port 8001 --reload \
  --log-level warning > /tmp/dbsherpa-backend.log 2>&1) &
BACKEND_PID=$!

# give backend a moment to bind (retry up to 10 s)
for i in 1 2 3 4 5; do
  sleep 2
  if curl -sf http://localhost:8001/api/health >/dev/null 2>&1; then
    ok "Backend health check passed (${i}x2s)"
    break
  fi
  if [ $i -eq 5 ]; then
    warn "Backend not responding after 10s — check /tmp/dbsherpa-backend.log"
  fi
done

# ── start frontend ───────────────────────────────────────────
log "Starting frontend on http://localhost:5174 ..."
(cd "$ROOT/frontend" && $NPM run dev -- --host 0.0.0.0) &
FRONTEND_PID=$!

sleep 2

echo ""
echo -e "${BOLD}${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${BOLD}  App ready${NC}"
echo -e "  ${CYAN}Frontend${NC}  →  ${BOLD}http://localhost:5174${NC}"
echo -e "  ${CYAN}Backend ${NC}  →  ${BOLD}http://localhost:8001${NC}"
echo -e "  ${CYAN}API docs${NC}  →  ${BOLD}http://localhost:8001/docs${NC}"
echo -e "${BOLD}${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo -e "  Press ${BOLD}Ctrl+C${NC} to stop both servers."
echo ""

# ── graceful shutdown ────────────────────────────────────────
cleanup() {
  echo ""
  log "Shutting down..."
  kill "$BACKEND_PID"  2>/dev/null || true
  kill "$FRONTEND_PID" 2>/dev/null || true
  ok "Done."
}
trap cleanup INT TERM

wait
