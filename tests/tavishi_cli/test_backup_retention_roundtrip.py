"""Tests for tavishi backup retention (--keep) and the session-store import round trip."""

from argparse import Namespace
from pathlib import Path

import pytest

import tavishi_cli.gateway_setup_service as service_setup
from tests.tavishi_cli.test_backup import _make_tavishi_tree


@pytest.fixture(autouse=True)
def _no_real_gateway_service(monkeypatch):
    """run_import() may start an existing gateway service post-restore; tests must
    never touch the host's systemd/launchd."""
    import tavishi_cli.gateway as gateway_mod

    monkeypatch.setattr(service_setup, "ensure_gateway_service", lambda **kw: False)
    monkeypatch.setattr(gateway_mod, "_is_service_running", lambda: False)


def test_run_backup_prunes_older_default_named_zips_but_not_others(tmp_path, monkeypatch):
    """Hourly `tavishi backup` callers accumulated 150+ zips; --keep bounds the default-named
    ones and leaves custom-named or foreign zips alone (#81317)."""
    from argparse import Namespace
    from tavishi_cli import backup as backup_mod

    home = tmp_path / ".tavishi"
    home.mkdir()
    (home / "config.yaml").write_text("model: x\n")
    monkeypatch.setenv("TAVISHI_HOME", str(home))
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    for i in range(4):
        (tmp_path / f"tavishi-backup-2026-01-0{i + 1}-000000.zip").write_bytes(b"old")
    (tmp_path / "my-archive.zip").write_bytes(b"mine")

    backup_mod.run_backup(Namespace(output=None, keep=2))

    kept = sorted(p.name for p in tmp_path.glob("tavishi-backup-*.zip"))
    assert len(kept) == 2 and kept[0] == "tavishi-backup-2026-01-04-000000.zip"
    assert (tmp_path / "my-archive.zip").exists()


@pytest.fixture
def tavishi_home(tmp_path):
    from persistence_assembly import close_stores_under

    home = tmp_path / ".tavishi"
    home.mkdir()
    try:
        yield home
    finally:
        close_stores_under(home)


def test_import_restores_the_session_store_with_its_message_uids(tmp_path, monkeypatch, tavishi_home):
    """A backup ships state.db as a SQLite snapshot and an import puts it back byte-for-byte: the durable
    message ids come back with the rows."""
    from persistence_assembly import close_stores_under, open_persistence, profile_scope
    from tests.fixtures.storage_read import conversation
    from tests.fixtures.storage_seed import seed_messages, seed_session

    _make_tavishi_tree(tavishi_home)
    with open_persistence(profile_scope(home=tavishi_home)) as store:
        seed_session(store, "s", "cli", model="m")
        seed_messages(store, "s", {"role": "user", "content": "q"}, {"role": "assistant", "content": "a"})
        uids = [m["message_uid"] for m in conversation(store, "s")]
    assert len(uids) == 2 and all(len(u) == 32 for u in uids)

    monkeypatch.setenv("TAVISHI_HOME", str(tavishi_home))
    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    from tavishi_cli.backup import run_backup, run_import

    out_zip = tmp_path / "backup.zip"
    run_backup(Namespace(output=str(out_zip)))
    # Closing the store leaves its POSIX header probe cached until profile teardown.
    close_stores_under(tavishi_home)
    for name in ("state.db", "state.db-wal", "state.db-shm"):
        (tavishi_home / name).unlink(missing_ok=True)
    assert run_import(Namespace(zipfile=str(out_zip), force=True)) is None

    with open_persistence(profile_scope(home=tavishi_home)) as restored:
        assert [m["message_uid"] for m in conversation(restored, "s")] == uids
