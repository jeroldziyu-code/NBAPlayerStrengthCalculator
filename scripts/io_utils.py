"""Shared I/O safety utilities: atomic file writes, cross-platform OS file locks, and SHA-256 hashing."""

from __future__ import annotations

import contextlib
import hashlib
import json
import os
import time
from pathlib import Path
from typing import Iterator


def atomic_write_bytes(dst: Path, data: bytes) -> None:
    """Write bytes to a sibling temp file, fsync to disk, and atomically replace dst."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(f".{dst.name}.{os.getpid()}.{time.time_ns()}.tmp")
    try:
        with tmp.open("wb") as fh:
            fh.write(data)
            fh.flush()
            try:
                os.fsync(fh.fileno())
            except OSError:
                pass
        os.replace(tmp, dst)
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass


def atomic_write_text(dst: Path, text: str, encoding: str = "utf-8") -> None:
    atomic_write_bytes(dst, text.encode(encoding))


def atomic_write_json(dst: Path, obj, *, indent: int | None = None) -> None:
    if indent is None:
        raw = json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
    else:
        raw = json.dumps(obj, indent=indent, ensure_ascii=False)
    atomic_write_text(dst, raw)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


class SyncLockError(RuntimeError):
    """Raised when a non-blocking OS file lock cannot be acquired."""


@contextlib.contextmanager
def os_file_lock(lock_path: Path, *, blocking: bool = False) -> Iterator[None]:
    """Cross-platform advisory/mandatory file lock (msvcrt on Windows, fcntl on POSIX)."""
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    fh = lock_path.open("a+b")
    try:
        fh.seek(0)
        if os.name == "nt":
            import msvcrt

            mode = msvcrt.LK_LOCK if blocking else msvcrt.LK_NBLCK
            try:
                msvcrt.locking(fh.fileno(), mode, 1)
            except OSError as exc:
                raise SyncLockError(f"Lock busy: {lock_path}") from exc
        else:
            import fcntl

            flags = fcntl.LOCK_EX | (0 if blocking else fcntl.LOCK_NB)
            try:
                fcntl.flock(fh.fileno(), flags)
            except OSError as exc:
                raise SyncLockError(f"Lock busy: {lock_path}") from exc
        try:
            yield
        finally:
            try:
                fh.seek(0)
                if os.name == "nt":
                    import msvcrt

                    msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
                else:
                    import fcntl

                    fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
            except OSError:
                pass
    finally:
        fh.close()
