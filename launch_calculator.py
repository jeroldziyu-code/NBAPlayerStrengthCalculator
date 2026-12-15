"""Threaded local HTTP server + Live NBA Auto-Sync Daemon for PSI Calculator (v1.4).

Endpoints:
  GET  /              -> Serves the interactive calculator UI from app/
  GET  /api/status    -> Live NBA sync metadata, recent finals, upcoming games & explicit capabilities
  POST /api/sync      -> Triggers an immediate live sync + PSI database rebuild (same-origin protected)

Flags:
  --port PORT         -> Override listen port (default PSI_PORT or 8791)
  --no-sync / --readonly -> Serve strictly read-only without mutating files or running background sync
  --no-open           -> Do not automatically open the browser tab
"""

from __future__ import annotations

import argparse
import datetime as dt
import http.server
import json
import os
import signal
import socketserver
import sys
import threading
import time
import urllib.parse
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
APP_DIR = ROOT / "app"
APP_DIR_RESOLVED = APP_DIR.resolve()
SCRIPTS_DIR = ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from live_nba_sync import load_prev_status, sync_live_nba  # noqa: E402

PORT = int(os.environ.get("PSI_PORT", "8791"))
AUTO_SYNC_INTERVAL_SEC = int(os.environ.get("PSI_SYNC_INTERVAL", "600"))
READONLY_MODE = False

SYNC_LOCK = threading.Lock()
STOP_EVENT = threading.Event()
SYNC_STATE = {
    "syncing": False,
    "last_error": None,
    "auto_sync_interval_sec": AUTO_SYNC_INTERVAL_SEC,
    "next_check_utc": None,
}


def get_full_status() -> dict:
    st = load_prev_status()
    st["syncing"] = SYNC_STATE["syncing"]
    st["last_error"] = SYNC_STATE["last_error"]
    st["auto_sync_interval_sec"] = SYNC_STATE["auto_sync_interval_sec"]
    st["next_check_utc"] = SYNC_STATE["next_check_utc"]
    st["capabilities"] = {"manual_sync": not READONLY_MODE}
    return st


def run_sync(force: bool = False) -> tuple[dict, bool]:
    """Run live sync if unlocked. Returns (status_dict, already_running)."""
    if READONLY_MODE:
        return get_full_status(), False
    if not SYNC_LOCK.acquire(blocking=False):
        return get_full_status(), True
    try:
        SYNC_STATE["syncing"] = True
        SYNC_STATE["last_error"] = None
        sync_live_nba(force=force, rebuild=True)
        return get_full_status(), False
    except Exception as exc:
        SYNC_STATE["last_error"] = str(exc)[:240]
        print(f"[auto-sync] warning: {exc}", flush=True)
        raise
    finally:
        SYNC_STATE["syncing"] = False
        SYNC_LOCK.release()


def auto_sync_loop() -> None:
    """Poll official NBA feed periodically and auto-rebuild as soon as games conclude."""
    if STOP_EVENT.wait(3.0):
        return
    while not STOP_EVENT.is_set():
        try:
            run_sync(force=False)
        except Exception:
            pass
        next_dt = dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=AUTO_SYNC_INTERVAL_SEC)
        SYNC_STATE["next_check_utc"] = next_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        if STOP_EVENT.wait(AUTO_SYNC_INTERVAL_SEC):
            return


def _is_safe_local_origin(origin_hdr: str | None, expected_port: int | None = None) -> bool:
    if not origin_hdr:
        return True
    try:
        parsed = urllib.parse.urlparse(origin_hdr)
        if parsed.scheme not in ("http", "https"):
            return False
        if parsed.hostname not in ("127.0.0.1", "localhost", "::1"):
            return False
        if expected_port is not None:
            actual_port = parsed.port or (443 if parsed.scheme == "https" else 80)
            if actual_port != expected_port:
                return False
        return True
    except Exception:
        return False


def _parse_single_range(range_hdr: str, file_size: int) -> tuple[int, int] | None:
    """RFC 9110 single byte range parser supporting prefix, bounded, and suffix ranges."""
    spec = range_hdr.replace("bytes=", "", 1).split(",")[0].strip()
    if "-" not in spec or file_size <= 0:
        return None
    s_str, e_str = spec.split("-", 1)
    if not s_str and not e_str:
        return None
    if not s_str:
        suffix = int(e_str)
        if suffix <= 0:
            return None
        start = max(0, file_size - suffix)
        return (start, file_size - 1)
    start = int(s_str)
    end = int(e_str) if e_str else file_size - 1
    if start < 0 or start >= file_size or end < start:
        return None
    return (start, min(end, file_size - 1))


class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


class CalculatorHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(APP_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-cache, must-revalidate")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def _send_json(self, code: int, obj: dict) -> None:
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _safe_fs_path(self) -> Path | None:
        fs_path = Path(self.translate_path(self.path)).resolve()
        if not fs_path.is_relative_to(APP_DIR_RESOLVED):
            return None
        return fs_path

    def do_GET(self):
        path_only = self.path.split("?", 1)[0]
        if path_only == "/api/status":
            self._send_json(200, get_full_status())
            return

        range_hdr = self.headers.get("Range")
        if range_hdr and range_hdr.startswith("bytes="):
            fs_path = self._safe_fs_path()
            if fs_path is None:
                self.send_error(403, "Forbidden")
                return
            if fs_path.is_file():
                file_size = fs_path.stat().st_size
                try:
                    bounds = _parse_single_range(range_hdr, file_size)
                except ValueError:
                    bounds = None
                if bounds is None:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{file_size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                start, end = bounds
                length = end - start + 1
                ctype = self.guess_type(str(fs_path))
                self.send_response(206)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
                self.send_header("Content-Length", str(length))
                self.end_headers()
                with fs_path.open("rb") as fh:
                    fh.seek(start)
                    rem = length
                    while rem > 0:
                        chunk = fh.read(min(65536, rem))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        rem -= len(chunk)
                return
        super().do_GET()

    def do_POST(self):
        path_only = self.path.split("?", 1)[0]
        if path_only == "/api/sync":
            if READONLY_MODE:
                self._send_json(403, {"ok": False, "error": "Server running in read-only mode"})
                return
            if not _is_safe_local_origin(self.headers.get("Origin"), PORT):
                self._send_json(403, {"ok": False, "error": "Cross-origin sync blocked"})
                return
            try:
                st, busy = run_sync(force=True)
                if busy:
                    self._send_json(202, {"ok": True, "already_running": True, "status": st})
                else:
                    self._send_json(200, {"ok": True, "already_running": False, "status": st})
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)[:240], "status": get_full_status()})
            return
        self._send_json(404, {"ok": False, "error": "Unknown API endpoint"})

    def log_message(self, format, *args):
        if args and (str(args[0]).startswith("POST") or (len(args) > 1 and str(args[1]).startswith(("4", "5")))):
            super().log_message(format, *args)


def main() -> None:
    global PORT, READONLY_MODE
    ap = argparse.ArgumentParser(description="Local HTTP Server & Live NBA Sync Daemon (PSI v1.4)")
    ap.add_argument("--port", type=int, default=PORT)
    ap.add_argument("--no-sync", "--readonly", dest="readonly", action="store_true", help="Disable background and manual sync")
    ap.add_argument("--no-open", action="store_true", help="Do not launch browser automatically")
    args = ap.parse_args()

    PORT = args.port
    READONLY_MODE = args.readonly
    os.chdir(APP_DIR)

    if not READONLY_MODE:
        watcher = threading.Thread(target=auto_sync_loop, name="nba-auto-sync", daemon=True)
        watcher.start()

    httpd = ThreadedTCPServer(("127.0.0.1", PORT), CalculatorHandler)

    def _handle_sig(_signum, _frame):
        STOP_EVENT.set()
        threading.Thread(target=httpd.shutdown, daemon=True).start()

    signal.signal(signal.SIGINT, _handle_sig)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, _handle_sig)

    url = f"http://127.0.0.1:{PORT}/"
    mode_tag = "Read-Only" if READONLY_MODE else f"Live Auto-Sync every {AUTO_SYNC_INTERVAL_SEC}s"
    print(f"NBA Player Strength Calculator PSI v1.4 ({mode_tag}) serving at {url}", flush=True)
    if not args.no_open and os.environ.get("NO_OPEN") != "1":
        try:
            webbrowser.open(url)
        except Exception:
            pass
    try:
        httpd.serve_forever()
    finally:
        STOP_EVENT.set()
        httpd.server_close()


if __name__ == "__main__":
    main()
