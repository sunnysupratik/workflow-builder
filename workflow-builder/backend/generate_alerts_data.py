"""
Generate CSV data for 5 FX FRO alert scenarios:
  FRO-001  SMITH_J   EUR/USD  → ESCALATE  (6 flags)
  FRO-002  CHEN_W    GBP/USD  → ESCALATE  (6 flags)
  FRO-003  GARCIA_M  EUR/JPY  → ESCALATE  (5 flags)
  FRO-004  PATEL_R   USD/CHF  → CLOSE     (0 flags)
  FRO-005  WILSON_T  AUD/USD  → CLOSE     (1 flag)

Run once:  python3 generate_alerts_data.py
"""
import csv, os
from pathlib import Path

OUT = Path(__file__).parent / "data"
OUT.mkdir(exist_ok=True)

# ─────────────────────────────────────────────────────────────────────────────
# ORDERS
# ─────────────────────────────────────────────────────────────────────────────
ORDER_HEADERS = ["order_id","entity_id","symbol","side","order_type",
                 "quantity","price","timestamp","status","counterparty","session"]

orders = [
    # ── FRO-001  SMITH_J  EUR/USD  2024-01-15  →  ESCALATE
    # BUY orders: 10 M total, 9 M filled  → fill_rate = 0.90
    # Many prop buys BEFORE large client EUR/USD buy lands at 09:28
    ("ORD-001","SMITH_J","EUR/USD","BUY","LIMIT",2000000,1.0920,"2024-01-15 08:45:00","FILLED","HSBC","LONDON"),
    ("ORD-002","SMITH_J","EUR/USD","BUY","LIMIT",2000000,1.0918,"2024-01-15 08:50:00","FILLED","BARC","LONDON"),
    ("ORD-003","SMITH_J","EUR/USD","BUY","LIMIT",1500000,1.0916,"2024-01-15 08:55:00","FILLED","CITI","LONDON"),
    ("ORD-004","SMITH_J","EUR/USD","BUY","LIMIT",2000000,1.0914,"2024-01-15 09:00:00","FILLED","JPM","LONDON"),
    ("ORD-005","SMITH_J","EUR/USD","BUY","MARKET",1500000,1.0925,"2024-01-15 09:05:00","FILLED","HSBC","LONDON"),
    ("ORD-006","SMITH_J","EUR/USD","BUY","LIMIT",500000,1.0923,"2024-01-15 09:25:00","CANCELLED","BARC","LONDON"),
    ("ORD-007","SMITH_J","EUR/USD","BUY","LIMIT",500000,1.0920,"2024-01-15 09:28:00","CANCELLED","CITI","LONDON"),
    ("ORD-008","SMITH_J","EUR/USD","SELL","MARKET",3000000,1.0942,"2024-01-15 09:35:00","FILLED","JPM","LONDON"),
    ("ORD-009","SMITH_J","EUR/USD","SELL","LIMIT",2000000,1.0940,"2024-01-15 09:42:00","FILLED","HSBC","LONDON"),
    # Client order (reference only – different entity)
    ("ORD-010","CLIENT_A","EUR/USD","BUY","MARKET",20000000,1.0938,"2024-01-15 09:28:00","FILLED","SMITH_J","LONDON"),

    # ── FRO-002  CHEN_W  GBP/USD  2024-01-16  →  ESCALATE
    # BUY orders: 9 M total, 8.5 M filled  → fill_rate = 0.944
    ("ORD-011","CHEN_W","GBP/USD","BUY","LIMIT",1500000,1.2700,"2024-01-16 10:00:00","FILLED","HSBC","LONDON"),
    ("ORD-012","CHEN_W","GBP/USD","BUY","LIMIT",2000000,1.2698,"2024-01-16 10:08:00","FILLED","BARC","LONDON"),
    ("ORD-013","CHEN_W","GBP/USD","BUY","LIMIT",1500000,1.2695,"2024-01-16 10:15:00","FILLED","CITI","LONDON"),
    ("ORD-014","CHEN_W","GBP/USD","BUY","LIMIT",2000000,1.2693,"2024-01-16 10:22:00","FILLED","JPM","LONDON"),
    ("ORD-015","CHEN_W","GBP/USD","BUY","LIMIT",1500000,1.2690,"2024-01-16 10:30:00","FILLED","HSBC","LONDON"),
    ("ORD-016","CHEN_W","GBP/USD","BUY","LIMIT",500000,1.2688,"2024-01-16 10:45:00","CANCELLED","BARC","LONDON"),
    ("ORD-017","CHEN_W","GBP/USD","SELL","MARKET",5000000,1.2722,"2024-01-16 11:15:00","FILLED","CITI","LONDON"),
    ("ORD-018","CLIENT_B","GBP/USD","BUY","MARKET",25000000,1.2718,"2024-01-16 11:00:00","FILLED","CHEN_W","LONDON"),

    # ── FRO-003  GARCIA_M  EUR/JPY  2024-01-17  →  ESCALATE
    # BUY orders: 11 M total, 9.5 M filled  → fill_rate = 0.864
    ("ORD-019","GARCIA_M","EUR/JPY","BUY","LIMIT",3000000,160.50,"2024-01-17 13:15:00","FILLED","HSBC","LONDON"),
    ("ORD-020","GARCIA_M","EUR/JPY","BUY","LIMIT",2500000,160.45,"2024-01-17 13:20:00","FILLED","BARC","LONDON"),
    ("ORD-021","GARCIA_M","EUR/JPY","BUY","LIMIT",2000000,160.40,"2024-01-17 13:28:00","FILLED","CITI","LONDON"),
    ("ORD-022","GARCIA_M","EUR/JPY","BUY","LIMIT",2000000,160.35,"2024-01-17 13:35:00","FILLED","JPM","LONDON"),
    ("ORD-023","GARCIA_M","EUR/JPY","BUY","LIMIT",1000000,160.32,"2024-01-17 13:45:00","CANCELLED","HSBC","LONDON"),
    ("ORD-024","GARCIA_M","EUR/JPY","BUY","LIMIT",500000,160.30,"2024-01-17 14:00:00","CANCELLED","BARC","LONDON"),
    ("ORD-025","GARCIA_M","EUR/JPY","SELL","MARKET",4000000,160.78,"2024-01-17 14:30:00","FILLED","CITI","LONDON"),
    ("ORD-026","CLIENT_C","EUR/JPY","BUY","MARKET",30000000,160.75,"2024-01-17 14:15:00","FILLED","GARCIA_M","LONDON"),

    # ── FRO-004  PATEL_R  USD/CHF  2024-01-18  →  CLOSE
    # BUY orders: 950 K total, 400 K filled  → fill_rate = 0.42 (below 0.5)
    # Small hedge; no suspicious pattern
    ("ORD-027","PATEL_R","USD/CHF","BUY","LIMIT",300000,0.9050,"2024-01-18 09:00:00","CANCELLED","HSBC","ZURICH"),
    ("ORD-028","PATEL_R","USD/CHF","BUY","LIMIT",400000,0.9045,"2024-01-18 09:20:00","FILLED","BARC","ZURICH"),
    ("ORD-029","PATEL_R","USD/CHF","BUY","LIMIT",250000,0.9040,"2024-01-18 09:45:00","CANCELLED","CITI","ZURICH"),

    # ── FRO-005  WILSON_T  AUD/USD  2024-01-19  →  CLOSE
    # BUY orders: 700 K total, 300 K filled  → fill_rate = 0.43 (below 0.5)
    # Pre-market market-making; trades are mostly BEFORE the order window
    ("ORD-030","WILSON_T","AUD/USD","BUY","LIMIT",200000,0.6550,"2024-01-19 07:30:00","CANCELLED","HSBC","SYDNEY"),
    ("ORD-031","WILSON_T","AUD/USD","BUY","LIMIT",300000,0.6545,"2024-01-19 07:45:00","FILLED","BARC","SYDNEY"),
    ("ORD-032","WILSON_T","AUD/USD","SELL","LIMIT",300000,0.6560,"2024-01-19 08:00:00","FILLED","JPM","SYDNEY"),
    ("ORD-033","WILSON_T","AUD/USD","BUY","LIMIT",200000,0.6548,"2024-01-19 08:15:00","CANCELLED","CITI","SYDNEY"),
]

with open(OUT / "orders.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(ORDER_HEADERS)
    w.writerows(orders)
print(f"orders.csv: {len(orders)} rows")


# ─────────────────────────────────────────────────────────────────────────────
# TRADES  (book_collector data)
# Designed so trade_metrics produces:
#   ESCALATE traders:  during_count ≥ 7,  before_count ≤ 2
#   CLOSE    traders:  during_count ≤ 4,  before_count ≥ during_count
# ─────────────────────────────────────────────────────────────────────────────
TRADE_HEADERS = ["trade_id","entity_id","symbol","side","quantity","price",
                 "timestamp","counterparty","trade_type","session"]

trades = [
    # ── SMITH_J EUR/USD  →  before=3  during=8  after=1
    # Median timestamp of 12 trades → 09:15 → window 08:45–09:45
    ("TRD-001","SMITH_J","EUR/USD","BUY",1000000,1.0915,"2024-01-15 08:00:00","HSBC","PROP","LONDON"),
    ("TRD-002","SMITH_J","EUR/USD","BUY",500000, 1.0917,"2024-01-15 08:15:00","BARC","PROP","LONDON"),
    ("TRD-003","SMITH_J","EUR/USD","BUY",500000, 1.0919,"2024-01-15 08:30:00","CITI","PROP","LONDON"),
    ("TRD-004","SMITH_J","EUR/USD","BUY",2000000,1.0920,"2024-01-15 09:00:00","JPM","PROP","LONDON"),
    ("TRD-005","SMITH_J","EUR/USD","BUY",2000000,1.0918,"2024-01-15 09:05:00","HSBC","PROP","LONDON"),
    ("TRD-006","SMITH_J","EUR/USD","BUY",1500000,1.0916,"2024-01-15 09:10:00","BARC","PROP","LONDON"),
    ("TRD-007","SMITH_J","EUR/USD","BUY",2000000,1.0914,"2024-01-15 09:15:00","CITI","PROP","LONDON"),
    ("TRD-008","SMITH_J","EUR/USD","BUY",1500000,1.0925,"2024-01-15 09:20:00","JPM","PROP","LONDON"),
    ("TRD-009","SMITH_J","EUR/USD","SELL",1000000,1.0938,"2024-01-15 09:25:00","HSBC","PROP","LONDON"),
    ("TRD-010","SMITH_J","EUR/USD","SELL",1000000,1.0940,"2024-01-15 09:30:00","BARC","PROP","LONDON"),
    ("TRD-011","SMITH_J","EUR/USD","SELL",2000000,1.0942,"2024-01-15 09:35:00","CITI","PROP","LONDON"),
    ("TRD-012","SMITH_J","EUR/USD","SELL",1000000,1.0935,"2024-01-15 10:00:00","JPM","PROP","LONDON"),

    # ── CHEN_W GBP/USD  →  before=1  during=8  after=1
    # Median timestamp of 10 trades → 10:20 → window 09:50–10:50
    ("TRD-013","CHEN_W","GBP/USD","BUY",500000, 1.2695,"2024-01-16 09:45:00","HSBC","PROP","LONDON"),
    ("TRD-014","CHEN_W","GBP/USD","BUY",1500000,1.2700,"2024-01-16 09:55:00","BARC","PROP","LONDON"),
    ("TRD-015","CHEN_W","GBP/USD","BUY",2000000,1.2698,"2024-01-16 10:05:00","CITI","PROP","LONDON"),
    ("TRD-016","CHEN_W","GBP/USD","BUY",1500000,1.2695,"2024-01-16 10:12:00","JPM","PROP","LONDON"),
    ("TRD-017","CHEN_W","GBP/USD","BUY",2000000,1.2693,"2024-01-16 10:18:00","HSBC","PROP","LONDON"),
    ("TRD-018","CHEN_W","GBP/USD","BUY",1500000,1.2690,"2024-01-16 10:25:00","BARC","PROP","LONDON"),
    ("TRD-019","CHEN_W","GBP/USD","BUY",1000000,1.2692,"2024-01-16 10:32:00","CITI","PROP","LONDON"),
    ("TRD-020","CHEN_W","GBP/USD","SELL",2000000,1.2718,"2024-01-16 10:40:00","JPM","PROP","LONDON"),
    ("TRD-021","CHEN_W","GBP/USD","SELL",2000000,1.2720,"2024-01-16 10:45:00","HSBC","PROP","LONDON"),
    ("TRD-022","CHEN_W","GBP/USD","SELL",1000000,1.2715,"2024-01-16 11:30:00","BARC","PROP","LONDON"),

    # ── GARCIA_M EUR/JPY  →  before=2  during=7  after=2
    # Median timestamp of 11 trades → 13:35 → window 13:05–14:05
    ("TRD-023","GARCIA_M","EUR/JPY","BUY",500000, 160.40,"2024-01-17 12:45:00","HSBC","PROP","LONDON"),
    ("TRD-024","GARCIA_M","EUR/JPY","BUY",500000, 160.45,"2024-01-17 13:00:00","BARC","PROP","LONDON"),
    ("TRD-025","GARCIA_M","EUR/JPY","BUY",3000000,160.50,"2024-01-17 13:15:00","CITI","PROP","LONDON"),
    ("TRD-026","GARCIA_M","EUR/JPY","BUY",2500000,160.45,"2024-01-17 13:20:00","JPM","PROP","LONDON"),
    ("TRD-027","GARCIA_M","EUR/JPY","BUY",2000000,160.40,"2024-01-17 13:28:00","HSBC","PROP","LONDON"),
    ("TRD-028","GARCIA_M","EUR/JPY","BUY",2000000,160.35,"2024-01-17 13:35:00","BARC","PROP","LONDON"),
    ("TRD-029","GARCIA_M","EUR/JPY","BUY",1000000,160.32,"2024-01-17 13:42:00","CITI","PROP","LONDON"),
    ("TRD-030","GARCIA_M","EUR/JPY","SELL",2000000,160.72,"2024-01-17 13:50:00","JPM","PROP","LONDON"),
    ("TRD-031","GARCIA_M","EUR/JPY","SELL",2000000,160.75,"2024-01-17 13:58:00","HSBC","PROP","LONDON"),
    ("TRD-032","GARCIA_M","EUR/JPY","SELL",1500000,160.70,"2024-01-17 14:30:00","BARC","PROP","LONDON"),
    ("TRD-033","GARCIA_M","EUR/JPY","SELL",500000, 160.68,"2024-01-17 14:45:00","CITI","PROP","LONDON"),

    # ── PATEL_R USD/CHF  →  before=4  during=4  after=2  (during ≤ before → CLOSE)
    # 10 trades evenly spread; order window sits in the middle
    ("TRD-034","PATEL_R","USD/CHF","BUY",100000,0.9045,"2024-01-18 08:00:00","HSBC","CORP","ZURICH"),
    ("TRD-035","PATEL_R","USD/CHF","BUY",100000,0.9048,"2024-01-18 08:15:00","BARC","CORP","ZURICH"),
    ("TRD-036","PATEL_R","USD/CHF","BUY",150000,0.9050,"2024-01-18 08:30:00","CITI","CORP","ZURICH"),
    ("TRD-037","PATEL_R","USD/CHF","SELL",100000,0.9052,"2024-01-18 08:45:00","JPM","CORP","ZURICH"),
    ("TRD-038","PATEL_R","USD/CHF","BUY",200000,0.9045,"2024-01-18 09:00:00","HSBC","CORP","ZURICH"),
    ("TRD-039","PATEL_R","USD/CHF","BUY",150000,0.9043,"2024-01-18 09:30:00","BARC","CORP","ZURICH"),
    ("TRD-040","PATEL_R","USD/CHF","SELL",100000,0.9048,"2024-01-18 09:45:00","CITI","CORP","ZURICH"),
    ("TRD-041","PATEL_R","USD/CHF","BUY",100000,0.9040,"2024-01-18 10:00:00","JPM","CORP","ZURICH"),
    ("TRD-042","PATEL_R","USD/CHF","SELL",150000,0.9055,"2024-01-18 10:15:00","HSBC","CORP","ZURICH"),
    ("TRD-043","PATEL_R","USD/CHF","SELL",100000,0.9058,"2024-01-18 10:30:00","BARC","CORP","ZURICH"),

    # ── WILSON_T AUD/USD  →  before=4  during=3  after=3  (during ≤ before → CLOSE)
    # Heavy pre-market activity; orders placed later are routine
    ("TRD-044","WILSON_T","AUD/USD","BUY",100000,0.6548,"2024-01-19 06:00:00","HSBC","MM","SYDNEY"),
    ("TRD-045","WILSON_T","AUD/USD","SELL",100000,0.6552,"2024-01-19 06:15:00","BARC","MM","SYDNEY"),
    ("TRD-046","WILSON_T","AUD/USD","BUY",150000,0.6545,"2024-01-19 06:30:00","CITI","MM","SYDNEY"),
    ("TRD-047","WILSON_T","AUD/USD","SELL",150000,0.6555,"2024-01-19 06:45:00","JPM","MM","SYDNEY"),
    ("TRD-048","WILSON_T","AUD/USD","BUY",200000,0.6542,"2024-01-19 07:30:00","HSBC","MM","SYDNEY"),
    ("TRD-049","WILSON_T","AUD/USD","SELL",100000,0.6558,"2024-01-19 07:45:00","BARC","MM","SYDNEY"),
    ("TRD-050","WILSON_T","AUD/USD","BUY",200000,0.6545,"2024-01-19 08:00:00","CITI","MM","SYDNEY"),
    ("TRD-051","WILSON_T","AUD/USD","SELL",150000,0.6562,"2024-01-19 08:15:00","JPM","MM","SYDNEY"),
    ("TRD-052","WILSON_T","AUD/USD","BUY",100000,0.6548,"2024-01-19 08:30:00","HSBC","MM","SYDNEY"),
    ("TRD-053","WILSON_T","AUD/USD","SELL",100000,0.6560,"2024-01-19 09:00:00","BARC","MM","SYDNEY"),
]

with open(OUT / "trades.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(TRADE_HEADERS)
    w.writerows(trades)
print(f"trades.csv: {len(trades)} rows")


# ─────────────────────────────────────────────────────────────────────────────
# COMMS
# ESCALATE traders → flagged keywords present
# CLOSE traders    → professional/clean language only
# ─────────────────────────────────────────────────────────────────────────────
COMMS_HEADERS = ["comm_id","entity_id","timestamp","channel","content","participants"]

comms = [
    # ── SMITH_J  (flagged: buy, move, now, position)
    ("COM-001","SMITH_J","2024-01-15 08:40:00","CHAT","Huge client about to buy EUR/USD - get in now before they move it","SMITH_J;DEALER_1"),
    ("COM-002","SMITH_J","2024-01-15 08:44:00","CHAT","Building position in EUR/USD, quiet","SMITH_J;DEALER_2"),
    ("COM-003","SMITH_J","2024-01-15 09:10:00","EMAIL","FX book update: long EUR/USD position on prop desk","SMITH_J;RISK"),
    ("COM-004","SMITH_J","2024-01-15 09:32:00","CHAT","Sell it off now, client order came through as expected","SMITH_J;DEALER_1"),
    ("COM-005","SMITH_J","2024-01-15 09:45:00","CHAT","Clean P&L on that EUR/USD trade today","SMITH_J;MGMT"),

    # ── CHEN_W  (flagged: buy, now, sell, position, quick)
    ("COM-006","CHEN_W","2024-01-16 09:55:00","CHAT","GBP/USD big order coming from institutional side - buy quick","CHEN_W;DEALER_3"),
    ("COM-007","CHEN_W","2024-01-16 10:03:00","CHAT","Getting in now on GBP/USD before the move","CHEN_W;DEALER_4"),
    ("COM-008","CHEN_W","2024-01-16 10:40:00","CHAT","Sell off the position now while price is elevated","CHEN_W;DEALER_3"),
    ("COM-009","CHEN_W","2024-01-16 11:20:00","EMAIL","GBP prop book reconciliation - profitable session","CHEN_W;RISK"),

    # ── GARCIA_M  (flagged: buy, now, move, sell)
    ("COM-010","GARCIA_M","2024-01-17 13:10:00","CHAT","EUR/JPY is going to move - buy now, client is lined up","GARCIA_M;DEALER_5"),
    ("COM-011","GARCIA_M","2024-01-17 13:14:00","CHAT","In position on EUR/JPY. Sell when client executes","GARCIA_M;DEALER_6"),
    ("COM-012","GARCIA_M","2024-01-17 14:20:00","CHAT","Sell it all off now - client just hit the market","GARCIA_M;DEALER_5"),
    ("COM-013","GARCIA_M","2024-01-17 14:35:00","EMAIL","EUR/JPY trade memo for compliance review","GARCIA_M;COMPLIANCE"),

    # ── PATEL_R  (clean – no flagged keywords)
    ("COM-014","PATEL_R","2024-01-18 09:05:00","EMAIL","Hedging corporate client USD/CHF exposure per mandate","PATEL_R;CORP_DESK"),
    ("COM-015","PATEL_R","2024-01-18 09:30:00","CHAT","USD/CHF hedge partially executed, continuing","PATEL_R;RISK"),
    ("COM-016","PATEL_R","2024-01-18 10:00:00","EMAIL","Hedge complete - within approved limits","PATEL_R;COMPLIANCE"),

    # ── WILSON_T  (clean – no flagged keywords)
    ("COM-017","WILSON_T","2024-01-19 07:00:00","EMAIL","Pre-market AUD/USD spreads are tight, standard MM session","WILSON_T;DESK"),
    ("COM-018","WILSON_T","2024-01-19 08:00:00","CHAT","AUD/USD liquidity normal, no unusual client flows","WILSON_T;RISK"),
    ("COM-019","WILSON_T","2024-01-19 08:45:00","EMAIL","Morning AUD/USD session closed flat, inventory neutral","WILSON_T;MGMT"),
]

with open(OUT / "comms.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(COMMS_HEADERS)
    w.writerows(comms)
print(f"comms.csv: {len(comms)} rows")


# ─────────────────────────────────────────────────────────────────────────────
# MARKET DATA  — one symbol per alert
# ─────────────────────────────────────────────────────────────────────────────
MKT_HEADERS = ["symbol","timestamp","bid","ask","mid","volume","spread_bps"]

market_data = []

def mkt(sym, dt_str, bid, spread_bps=3.0, vol=50000000):
    ask = round(bid + bid * spread_bps / 1e4, 5)
    mid = round((bid + ask) / 2, 5)
    return (sym, dt_str, bid, ask, mid, vol, spread_bps)

# EUR/USD  2024-01-15  (price rises after client order hits at 09:28)
for ts, bid in [
    ("2024-01-15 08:30:00",1.0910),("2024-01-15 08:45:00",1.0915),
    ("2024-01-15 09:00:00",1.0918),("2024-01-15 09:15:00",1.0922),
    ("2024-01-15 09:28:00",1.0930),("2024-01-15 09:35:00",1.0940),
    ("2024-01-15 09:45:00",1.0938),("2024-01-15 10:00:00",1.0935),
]:
    market_data.append(mkt("EUR/USD", ts, bid))

# GBP/USD  2024-01-16  (price rises after institutional flow at 11:00)
for ts, bid in [
    ("2024-01-16 09:30:00",1.2688),("2024-01-16 10:00:00",1.2695),
    ("2024-01-16 10:15:00",1.2698),("2024-01-16 10:30:00",1.2700),
    ("2024-01-16 11:00:00",1.2710),("2024-01-16 11:15:00",1.2720),
    ("2024-01-16 11:30:00",1.2718),("2024-01-16 12:00:00",1.2715),
]:
    market_data.append(mkt("GBP/USD", ts, bid, spread_bps=4.0))

# EUR/JPY  2024-01-17  (price rises sharply after client at 14:15)
for ts, bid in [
    ("2024-01-17 13:00:00",160.30),("2024-01-17 13:15:00",160.38),
    ("2024-01-17 13:30:00",160.42),("2024-01-17 13:45:00",160.48),
    ("2024-01-17 14:00:00",160.55),("2024-01-17 14:15:00",160.68),
    ("2024-01-17 14:30:00",160.75),("2024-01-17 15:00:00",160.70),
]:
    market_data.append(mkt("EUR/JPY", ts, bid, spread_bps=8.0))

# USD/CHF  2024-01-18  (stable — no unusual move)
for ts, bid in [
    ("2024-01-18 08:00:00",0.9042),("2024-01-18 08:30:00",0.9045),
    ("2024-01-18 09:00:00",0.9048),("2024-01-18 09:30:00",0.9046),
    ("2024-01-18 10:00:00",0.9044),("2024-01-18 10:30:00",0.9047),
]:
    market_data.append(mkt("USD/CHF", ts, bid, spread_bps=2.0))

# AUD/USD  2024-01-19  (normal pre-market ranging)
for ts, bid in [
    ("2024-01-19 06:00:00",0.6542),("2024-01-19 06:30:00",0.6545),
    ("2024-01-19 07:00:00",0.6548),("2024-01-19 07:30:00",0.6550),
    ("2024-01-19 08:00:00",0.6548),("2024-01-19 08:30:00",0.6545),
    ("2024-01-19 09:00:00",0.6550),
]:
    market_data.append(mkt("AUD/USD", ts, bid, spread_bps=5.0))

with open(OUT / "market_data.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(MKT_HEADERS)
    w.writerows(market_data)
print(f"market_data.csv: {len(market_data)} rows")

print("\nAll CSV files written to", OUT)
print("\nExpected outcomes:")
print("  FRO-001 SMITH_J   EUR/USD  → ESCALATE")
print("  FRO-002 CHEN_W    GBP/USD  → ESCALATE")
print("  FRO-003 GARCIA_M  EUR/JPY  → ESCALATE")
print("  FRO-004 PATEL_R   USD/CHF  → CLOSE")
print("  FRO-005 WILSON_T  AUD/USD  → CLOSE")
