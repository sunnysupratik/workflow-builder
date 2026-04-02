#!/usr/bin/env bash
# Smoke-tests every backend endpoint and the new features.
# Run AFTER start.sh has both servers up.

BASE="http://localhost:8001"
PASS=0; FAIL=0

check() {
  local label="$1"; local cmd="$2"; local expect="$3"
  local out; out=$(eval "$cmd" 2>&1)
  if echo "$out" | grep -q "$expect"; then
    echo "  ✓  $label"
    ((PASS++))
  else
    echo "  ✗  $label"
    echo "     got: $(echo "$out" | head -1)"
    ((FAIL++))
  fi
}

echo ""
echo "=== Backend health ==="
check "Health endpoint"          "curl -s $BASE/api/health"           '"status":"ok"'
check "API key loaded"           "curl -s $BASE/api/health"           '"api_key_set":true'
check "Node catalog returns 31 nodes" \
  "curl -s $BASE/api/node-types | /usr/local/bin/python3 -c \"import sys,json; d=json.load(sys.stdin); print(len(d['nodes']))\"" \
  "31"

echo ""
echo "=== Data endpoints ==="
check "Orders endpoint"   "curl -s '$BASE/api/data/orders?limit=3'"   '"rows"'
check "Trades endpoint"   "curl -s '$BASE/api/data/trades?limit=3'"   '"rows"'
check "Market endpoint"   "curl -s '$BASE/api/data/market?limit=3'"   '"rows"'
check "Comms endpoint"    "curl -s '$BASE/api/data/comms?limit=3'"    '"rows"'
check "Orders filtered"   "curl -s '$BASE/api/data/orders?trader_id=TRADER_001&limit=5'" '"status":"OK"'

echo ""
echo "=== HTTP Request node (new) ==="
check "Node test — GET orders" \
  "curl -s -X POST $BASE/api/node/test \
    -H 'Content-Type: application/json' \
    -d '{\"endpoint\":\"http://localhost:8001/api/data/orders\",\"method\":\"GET\",\"params\":{\"limit\":\"3\"}}'" \
  '"status":"OK"'

echo ""
echo "=== Real data passing — workflow execution ==="
echo "  (streaming SSE — collecting first 8 events…)"

EVENTS=$(curl -s --max-time 30 -N \
  -X POST "$BASE/api/workflow/execute" \
  -H "Content-Type: application/json" \
  -d '{
    "nodes": [
      {"id":"n1","data":{"type":"trigger","label":"Alert Trigger","config":{"alert_type":"fx_front_running","alert_id":"TEST-001","trader_id":"TRADER_001","instrument":"EUR/USD","window_minutes":60}}},
      {"id":"n2","data":{"type":"order_collector","label":"Order Collector","config":{}}},
      {"id":"n3","data":{"type":"routing_engine","label":"Routing Engine","config":{}}}
    ],
    "edges": [
      {"source":"n1","target":"n2"},
      {"source":"n2","target":"n3"}
    ]
  }' 2>&1 | head -40)

if echo "$EVENTS" | grep -q "node_start"; then
  echo "  ✓  SSE stream starts"
  ((PASS++))
else
  echo "  ✗  SSE stream did not start"
  ((FAIL++))
fi

if echo "$EVENTS" | grep -q "node_complete"; then
  echo "  ✓  node_complete events received"
  ((PASS++))
else
  echo "  ✗  no node_complete events"
  ((FAIL++))
fi

if echo "$EVENTS" | grep -q "inputs_snapshot"; then
  echo "  ✓  inputs_snapshot present (data passing works)"
  ((PASS++))
else
  echo "  ✗  inputs_snapshot missing (data NOT flowing between nodes)"
  ((FAIL++))
fi

if echo "$EVENTS" | grep -q "TRADER_001"; then
  echo "  ✓  trader_id flows from trigger into downstream nodes"
  ((PASS++))
else
  echo "  ✗  trader_id not propagating downstream"
  ((FAIL++))
fi

if echo "$EVENTS" | grep -q "workflow_done"; then
  echo "  ✓  workflow_done received"
  ((PASS++))
else
  echo "  ✗  workflow_done not received"
  ((FAIL++))
fi

echo ""
echo "=== HTTP Request node in workflow ==="
HTTP_EVENTS=$(curl -s --max-time 15 -N \
  -X POST "$BASE/api/workflow/execute" \
  -H "Content-Type: application/json" \
  -d '{
    "nodes": [
      {"id":"h1","data":{"type":"http_request","label":"HTTP Request","config":{
        "endpoint":"http://localhost:8001/api/data/orders",
        "method":"GET",
        "params":{"limit":"5"}
      }}}
    ],
    "edges": []
  }' 2>&1 | head -20)

if echo "$HTTP_EVENTS" | grep -q '"status": "OK"'; then
  echo "  ✓  HTTP Request node makes real call and returns OK"
  ((PASS++))
else
  echo "  ✗  HTTP Request node failed"
  ((FAIL++))
fi

echo ""
echo "========================================"
echo "  Results: $PASS passed, $FAIL failed"
echo "========================================"
echo ""
