"""Threaded local HTTP server + Live NBA Auto-Sync Daemon for PSI Calculator (v1.2).

Endpoints:
  GET  /              -> Serves the interactive calculator UI from app/
  GET  /api/status    -> Live NBA sync metadata, recent finals, upcoming games & daemon state
  POST /api/sync      -> Triggers an immediate live sync + PSI database rebuild

Background Auto-Sync Watcher:
  Checks official NBA stats feed every 10 minutes (600s). Whenever the day's games conclude
  and final stats are tallied (source_updated_utc changes), it automatically downloads the
  latest live-season data (~140 KB), rebuilds app/data/psi_database.json atomically, and
  increments data_version so open browser tabs hot-reload the updated rankings automatically.
"""

from __future__ import annotations

import datetime as dt
import http.server
import json
import os
import socketserver
import sys
import threading
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).parent
APP_DIR = ROOT / "app"
SCRIPTS_DIR = ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from live_nba_sync import load_prev_status, sync_live_nba  # noqa: E402

PORT = int(os.environ.get("PSI_PORT", "8791"))
AUTO_SYNC_INTERVAL_SEC = int(os.environ.get("PSI_SYNC_INTERVAL", "600"))

SYNC_LOCK = threading.Lock()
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
    return st


def run_sync(force: bool = False) -> dict:
    acquired = SYNC_LOCK.acquire(blocking=force)
    if not acquired:
        return get_full_status()
    try:
        SYNC_STATE["syncing"] = True
        SYNC_STATE["last_error"] = None
        sync_live_nba(force=force, rebuild=True)
        return get_full_status()
    except Exception as exc:
        SYNC_STATE["last_error"] = str(exc)[:240]
        print(f"[auto-sync] warning: {exc}", flush=True)
        raise
    finally:
        SYNC_STATE["syncing"] = False
        SYNC_LOCK.release()


def auto_sync_loop() -> None:
    """Poll official NBA feed periodically and auto-rebuild as soon as games conclude."""
    time.sleep(3)
    while True:
        try:
            run_sync(force=False)
        except Exception:
            pass
        next_dt = dt.datetime.now(dt.timezone.utc) + dt.timedelta(seconds=AUTO_SYNC_INTERVAL_SEC)
        SYNC_STATE["next_check_utc"] = next_dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        time.sleep(AUTO_SYNC_INTERVAL_SEC)


class ThreadedTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


class CalculatorHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(APP_DIR), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, code: int, obj: dict) -> None:
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        path_only = self.path.split("?", 1)[0]
        if path_only == "/api/status":
            self._send_json(200, get_full_status())
            return
        # Support HTTP Range (206 Partial Content) so <video> seeking & chapter jumps work smoothly locally
        range_hdr = self.headers.get("Range")
        if range_hdr and range_hdr.startswith("bytes="):
            fs_path = Path(self.translate_path(self.path))
            if fs_path.is_file():
                file_size = fs_path.stat().st_size
                try:
                    spec = range_hdr.replace("bytes=", "", 1).split(",")[0].strip()
                    s_str, e_str = spec.split("-", 1)
                    start = int(s_str) if s_str else 0
                    end = int(e_str) if e_str else file_size - 1
                    end = min(end, file_size - 1)
                    if start <= end < file_size:
                        length = end - start + 1
                        ctype = self.guess_type(str(fs_path))
                        self.send_response(206)
                        self.send_header("Content-Type", ctype)
                        self.send_header("Accept-Ranges", "bytes")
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
                except Exception:
                    pass
        super().do_GET()

    def do_POST(self):
        path_only = self.path.split("?", 1)[0]
        if path_only == "/api/sync":
            try:
                st = run_sync(force=True)
                self._send_json(200, {"ok": True, "status": st})
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)[:240], "status": get_full_status()})
            return
        self._send_json(404, {"ok": False, "error": "Unknown API endpoint"})

    def log_message(self, format, *args):
        # Keep console output clean; only log API calls or errors
        if args and (str(args[0]).startswith("POST") or (len(args) > 1 and str(args[1]).startswith(("4", "5")))):
            super().log_message(format, *args)


if __name__ == "__main__":
    os.chdir(APP_DIR)
    watcher = threading.Thread(target=auto_sync_loop, name="nba-auto-sync", daemon=True)
    watcher.start()

    with ThreadedTCPServer(("127.0.0.1", PORT), CalculatorHandler) as httpd:
        url = f"http://127.0.0.1:{PORT}/"
        print(f"NBA Player Strength Calculator (Live Auto-Sync every {AUTO_SYNC_INTERVAL_SEC}s) serving at {url}", flush=True)
        if os.environ.get("NO_OPEN") != "1":
            try:
                webbrowser.open(url)
            except Exception:
                pass
        httpd.serve_forever()
