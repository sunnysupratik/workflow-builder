"""
Node runner registry.

Each module in this package exposes:
  CATALOG: list[str]  — node types it handles
  run(node_type, config, inputs) -> dict

The executor calls dispatch(node_type, config, inputs).
Falls back to None when no module claims the type (executor uses mock).
"""
from __future__ import annotations
from typing import Any

from . import collectors, analysers, filters, outputs

_MODULES = [collectors, analysers, filters, outputs]
_REGISTRY: dict[str, Any] = {}

for _mod in _MODULES:
    for _ntype in _mod.CATALOG:
        _REGISTRY[_ntype] = _mod


def dispatch(node_type: str, config: dict, inputs: dict) -> dict | None:
    """Run node_type if a real implementation exists; return None if not."""
    mod = _REGISTRY.get(node_type)
    if mod is None:
        return None
    return mod.run(node_type, config, inputs)
