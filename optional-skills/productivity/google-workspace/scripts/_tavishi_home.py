"""Resolve TAVISHI_HOME for standalone skill scripts.

Skill scripts may run outside the Tavishi process (e.g. system Python,
nix env, CI) where ``tavishi_constants`` is not importable.  This module
provides the same ``get_tavishi_home()`` and ``display_tavishi_home()``
contracts as ``tavishi_constants`` without requiring it on ``sys.path``.

When ``tavishi_constants`` IS available it is used directly so that any
future enhancements (profile resolution, Docker detection, etc.) are
picked up automatically.  The fallback path replicates the core logic
from ``tavishi_constants.py`` using only the stdlib.

All scripts under ``google-workspace/scripts/`` should import from here
instead of duplicating the ``TAVISHI_HOME = Path(os.getenv(...))`` pattern.
"""

from __future__ import annotations

import os
from pathlib import Path

try:
    from tavishi_constants import display_tavishi_home
    from tavishi_constants import get_tavishi_home
except (ModuleNotFoundError, ImportError):

    def get_tavishi_home() -> Path:
        """Return the Tavishi home directory (default: ~/.tavishi).

        Mirrors ``tavishi_constants.get_tavishi_home()``."""
        val = os.environ.get("TAVISHI_HOME", "").strip()
        return Path(val) if val else Path.home() / ".tavishi"

    def display_tavishi_home() -> str:
        """Return a user-friendly ``~/``-shortened display string.

        Mirrors ``tavishi_constants.display_tavishi_home()``."""
        home = get_tavishi_home()
        try:
            return "~/" + home.relative_to(Path.home()).as_posix()
        except ValueError:
            return str(home)
