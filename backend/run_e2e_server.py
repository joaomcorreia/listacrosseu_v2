"""Run the isolated local backend used by the Playwright regression suite."""

from __future__ import annotations

import os
import sqlite3
import shutil
import signal
import subprocess
import sys
from pathlib import Path


BACKEND_ROOT = Path(__file__).resolve().parent
E2E_ROOT = BACKEND_ROOT / ".e2e"
DATABASE_PATH = E2E_ROOT / "db.sqlite3"
SOURCE_DATABASE_PATH = BACKEND_ROOT / "db.sqlite3"


def run_management(*arguments: str, env: dict[str, str]) -> None:
    subprocess.run(
        [sys.executable, "manage.py", *arguments],
        cwd=BACKEND_ROOT,
        env=env,
        check=True,
    )


def main() -> int:
    E2E_ROOT.mkdir(exist_ok=True)
    for suffix in ("", "-journal", "-wal", "-shm"):
        DATABASE_PATH.with_name(f"{DATABASE_PATH.name}{suffix}").unlink(missing_ok=True)
    if not SOURCE_DATABASE_PATH.is_file():
        raise RuntimeError(f"Missing local baseline database: {SOURCE_DATABASE_PATH}")
    # Seed immutable reference data one-way into the disposable E2E database.
    # All migrations, fixture resets, sessions, and test writes use DATABASE_PATH.
    shutil.copy2(SOURCE_DATABASE_PATH, DATABASE_PATH)

    env = os.environ.copy()
    env.update(
        {
            "DJANGO_DEBUG": "1",
            "DJANGO_SQLITE_PATH": str(DATABASE_PATH),
            "DJANGO_ALLOWED_HOSTS": "127.0.0.1,localhost",
            "PUBLIC_SITE_URL": "http://127.0.0.1:3015",
            "NEXT_PUBLIC_SITE_URL": "http://127.0.0.1:3015",
            "DJANGO_CSRF_TRUSTED_ORIGINS": "http://127.0.0.1:3015",
            "DJANGO_CORS_ALLOWED_ORIGINS": "http://127.0.0.1:3015",
            "EXPOSE_PUBLIC_DEBUG_ENDPOINTS": "True",
            "GENERATED_WEBSITES_ENABLED": "True",
            "DJANGO_SQLITE_TIMEOUT": "120",
        }
    )
    with sqlite3.connect(DATABASE_PATH) as connection:
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("PRAGMA busy_timeout=30000")
    run_management("migrate", "--noinput", env=env)
    run_management("prepare_regression_fixtures", env=env)

    server = subprocess.Popen(
        [sys.executable, "manage.py", "runserver", "127.0.0.1:8021", "--noreload"],
        cwd=BACKEND_ROOT,
        env=env,
    )

    def stop_server(*_args: object) -> None:
        if server.poll() is None:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()

    signal.signal(signal.SIGINT, stop_server)
    signal.signal(signal.SIGTERM, stop_server)
    try:
        return server.wait()
    finally:
        stop_server()


if __name__ == "__main__":
    raise SystemExit(main())
