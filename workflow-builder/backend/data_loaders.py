"""
Schema-validated CSV loaders for FX-FRO surveillance data.
Data files live in backend/data/. Path is resolved relative to this file.
"""
from __future__ import annotations

import functools
import logging
from pathlib import Path

import pandas as pd

logger = logging.getLogger(__name__)

_DATA_DIR = Path(__file__).parent / "data"

ORDERS_SCHEMA = {
    "order_id": str, "entity_id": str, "symbol": str, "side": str,
    "order_type": str, "quantity": float, "price": float,
    "timestamp": str, "status": str, "counterparty": str, "session": str,
}
TRADES_SCHEMA = {
    "trade_id": str, "entity_id": str, "symbol": str, "side": str,
    "quantity": float, "price": float, "timestamp": str,
    "counterparty": str, "trade_type": str, "session": str,
}
MARKET_DATA_SCHEMA = {
    "symbol": str, "timestamp": str, "bid": float, "ask": float,
    "mid": float, "volume": float, "spread_bps": float,
}
COMMS_SCHEMA = {
    "comm_id": str, "entity_id": str, "timestamp": str,
    "channel": str, "content": str, "participants": str,
}


@functools.lru_cache(maxsize=16)
def _load_csv(path: str, schema_tuple: tuple) -> pd.DataFrame:
    schema = dict(schema_tuple)
    p = Path(path)
    if not p.exists():
        logger.warning("Data file not found: %s", path)
        return pd.DataFrame(columns=list(schema.keys()))
    df = pd.read_csv(p, dtype=str)
    for col in schema:
        if col not in df.columns:
            df[col] = ""
    for col, dtype in schema.items():
        if dtype == float:
            df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0.0)
    if "timestamp" in df.columns:
        df["timestamp"] = pd.to_datetime(df["timestamp"], errors="coerce")
    return df[list(schema.keys())]


def load_orders(fname: str = "orders.csv") -> pd.DataFrame:
    return _load_csv(str(_DATA_DIR / fname), tuple(ORDERS_SCHEMA.items()))

def load_trades(fname: str = "trades.csv") -> pd.DataFrame:
    return _load_csv(str(_DATA_DIR / fname), tuple(TRADES_SCHEMA.items()))

def load_market_data(fname: str = "market_data.csv") -> pd.DataFrame:
    return _load_csv(str(_DATA_DIR / fname), tuple(MARKET_DATA_SCHEMA.items()))

def load_comms(fname: str = "comms.csv") -> pd.DataFrame:
    return _load_csv(str(_DATA_DIR / fname), tuple(COMMS_SCHEMA.items()))
