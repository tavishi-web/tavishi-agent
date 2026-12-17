"""Resolve TAVISHI_HOME for standalone skill scripts.

Skill scripts may run outside the Tavishi process (system Python, nix env,
CI) where ``tavishi_constants`` is not importable.  This module provides the
same ``get_tavishi_home()`` contract without requiring it on ``sys.path``.

When ``tavishi_constants`` IS available it is used directly so profile
resolution and any future enhancements are picked up automatically.
"""

from __future__ import annotations

import os
from pathlib import Path

try:
    from tavishi_constants import get_tavishi_home
except (ModuleNotFoundError, ImportError):

    def get_tavishi_home() -> Path:
        """Return the Tavishi home directory (default: ``~/.tavishi``)."""
        val = os.environ.get("TAVISHI_HOME", "").strip()
        return Path(val) if val else Path.home() / ".tavishi"
