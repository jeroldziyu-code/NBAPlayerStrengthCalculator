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
import re
import secrets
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

# Local in-memory mirror of Netlify Blobs `/api/room` for Spin-Draft 5v5 PK multiplayer testing
ROOMS_LOCK = threading.Lock()
ROOMS_STORE: dict[str, dict] = {}
ROOM_TTL_MS = 24 * 60 * 60 * 1000
ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _room_clean_code(raw: str | None) -> str:
    s = str(raw or "").strip().upper()
    return s if re.match(r"^[A-Z0-9]{4,8}$", s) else ""


def _room_sanitize_name(raw: object, fallback: str) -> str:
    s = str(raw or "").strip()[:24]
    return s or fallback


def _room_sanitize_roster(arr: object) -> list:
    out: list = [None, None, None, None, None]
    if not isinstance(arr, list):
        return out
    for i in range(min(5, len(arr))):
        x = arr[i]
        if isinstance(x, dict) and isinstance(x.get("id"), str) and re.match(r"^[a-z0-9_]+$", x["id"], re.I):
            raw_ver = x.get("ver")
            if isinstance(raw_ver, int) and not isinstance(raw_ver, bool):
                ver: object = raw_ver
            elif raw_ver == "career":
                ver = "career"
            elif re.match(r"^\d{4}$", str(raw_ver or "")):
                ver = int(str(raw_ver))
            else:
                ver = "prime"
            tm = x.get("tm")
            out[i] = {"id": x["id"], "ver": ver, "tm": tm[:6] if isinstance(tm, str) else ""}
    return out


def _room_sanitize_spin(raw: object) -> dict | None:
    if not isinstance(raw, dict):
        return None
    tm = str(raw.get("tm") or "").upper()
    if not re.match(r"^[A-Z]{2,4}$", tm):
        return None
    yr_raw = raw.get("year")
    try:
        yr = int(yr_raw) if yr_raw is not None else None
    except (TypeError, ValueError):
        yr = None
    return {"tm": tm, "year": yr, "spinning": bool(raw.get("spinning"))}


def _room_public_side(side: dict | None) -> dict:
    if not side:
        return {"joined": False, "name": "", "roster": [None, None, None, None, None], "spin": None, "rerollsLeft": 1, "updatedAt": 0}
    return {
        "joined": bool(side.get("joined")),
        "name": side.get("name", ""),
        "roster": _room_sanitize_roster(side.get("roster")),
        "spin": side.get("spin"),
        "rerollsLeft": side.get("rerollsLeft", 1),
        "updatedAt": side.get("updatedAt", 0),
    }


def _room_compute_view(entry: dict) -> dict:
    meta = entry["meta"]
    pub_a = _room_public_side(entry.get("sideA"))
    pub_b = _room_public_side(entry.get("sideB"))
    cnt_a = sum(1 for x in pub_a["roster"] if x)
    cnt_b = sum(1 for x in pub_b["roster"] if x)
    turn = "both"
    if meta["turnMode"] == "alternating":
        if cnt_a >= 5 and cnt_b >= 5:
            turn = "done"
        elif cnt_a <= cnt_b:
            turn = "A"
        else:
            turn = "B"
    elif cnt_a >= 5 and cnt_b >= 5:
        turn = "done"
    return {
        "code": meta["code"],
        "mode": meta["mode"],
        "turnMode": meta["turnMode"],
        "fitWeight": meta["fitWeight"],
        "ruleset": meta["ruleset"],
        "seed": meta["seed"],
        "rematchCount": meta.get("rematchCount", 0),
        "turn": turn,
        "sideA": pub_a,
        "sideB": pub_b,
        "updatedAt": max(meta.get("updatedAt", 0), pub_a["updatedAt"], pub_b["updatedAt"]),
    }


def handle_local_room_api(method: str, query_str: str, body: dict | None = None) -> tuple[int, dict]:
    """Thread-safe local mirror of netlify/functions/room.mjs (/api/room)."""
    now = int(time.time() * 1000)
    with ROOMS_LOCK:
        # Opportunistic TTL pruning
        expired = [k for k, v in ROOMS_STORE.items() if v["meta"].get("expiresAt", 0) < now]
        for k in expired:
            ROOMS_STORE.pop(k, None)

        if method == "GET":
            qs = urllib.parse.parse_qs(query_str)
            code = _room_clean_code((qs.get("code") or [""])[0])
            if not code:
                return 200, {"ok": True, "available": True, "provider": "local-memory"}
            entry = ROOMS_STORE.get(code)
            if not entry:
                return 404, {"error": "Room not found or expired"}
            return 200, {"ok": True, "room": _room_compute_view(entry)}

        if method != "POST":
            return 405, {"error": "Method not allowed"}

        payload = body if isinstance(body, dict) else {}
        action = str(payload.get("action") or "")

        if action == "create":
            code = ""
            for _ in range(8):
                cand = "".join(secrets.choice(ROOM_CODE_ALPHABET) for _ in range(4))
                if cand not in ROOMS_STORE:
                    code = cand
                    break
            if not code:
                return 503, {"error": "Could not allocate unique room code, retry"}
            try:
                fw = float(payload.get("fitWeight", 0.28))
            except (TypeError, ValueError):
                fw = 0.28
            fw = max(0.10, min(0.45, fw))
            token_a = secrets.token_hex(16)
            meta = {
                "code": code,
                "mode": "team_year" if payload.get("mode") == "team_year" else "franchise",
                "turnMode": "alternating" if payload.get("turnMode") == "alternating" else "simultaneous",
                "fitWeight": fw,
                "ruleset": payload.get("ruleset") if payload.get("ruleset") in ("neutral", "physical90s", "pace2020s") else "neutral",
                "seed": secrets.randbelow(1_000_000_000),
                "rematchCount": 0,
                "createdAt": now,
                "updatedAt": now,
                "expiresAt": now + ROOM_TTL_MS,
            }
            side_a = {
                "joined": True,
                "token": token_a,
                "name": _room_sanitize_name(payload.get("name"), "Player A"),
                "roster": [None, None, None, None, None],
                "spin": None,
                "rerollsLeft": 1,
                "updatedAt": now,
            }
            side_b = {
                "joined": False,
                "token": "",
                "name": "",
                "roster": [None, None, None, None, None],
                "spin": None,
                "rerollsLeft": 1,
                "updatedAt": now,
            }
            ROOMS_STORE[code] = {"meta": meta, "sideA": side_a, "sideB": side_b}
            return 200, {"ok": True, "code": code, "side": "A", "token": token_a, "room": _room_compute_view(ROOMS_STORE[code])}

        code = _room_clean_code(payload.get("code"))
        if not code:
            return 400, {"error": "Missing valid room code"}
        entry = ROOMS_STORE.get(code)
        if not entry:
            return 404, {"error": "Room not found or expired"}
        meta, side_a, side_b = entry["meta"], entry["sideA"], entry["sideB"]

        if action == "join":
            req_tok = str(payload.get("token") or "")
            if req_tok and side_a.get("token") == req_tok:
                return 200, {"ok": True, "code": code, "side": "A", "token": req_tok, "room": _room_compute_view(entry)}
            if req_tok and side_b.get("token") == req_tok:
                return 200, {"ok": True, "code": code, "side": "B", "token": req_tok, "room": _room_compute_view(entry)}
            if not side_b.get("joined"):
                token_b = secrets.token_hex(16)
                entry["sideB"] = {
                    "joined": True,
                    "token": token_b,
                    "name": _room_sanitize_name(payload.get("name"), "Player B"),
                    "roster": [None, None, None, None, None],
                    "spin": None,
                    "rerollsLeft": 1,
                    "updatedAt": now,
                }
                return 200, {"ok": True, "code": code, "side": "B", "token": token_b, "room": _room_compute_view(entry)}
            return 200, {"ok": True, "code": code, "side": "spectator", "token": "", "room": _room_compute_view(entry)}

        if action == "sync_side":
            req_tok = str(payload.get("token") or "")
            is_a = bool(req_tok and side_a.get("token") == req_tok)
            is_b = bool(req_tok and side_b.get("token") == req_tok)
            if not is_a and not is_b:
                return 403, {"error": "Unauthorized room token"}
            mine = side_a if is_a else side_b
            opp = side_b if is_a else side_a
            next_roster = _room_sanitize_roster(payload.get("roster"))
            opp_ids = {x["id"] for x in opp.get("roster", []) if isinstance(x, dict) and x.get("id")}
            for pick in next_roster:
                if pick and pick["id"] in opp_ids:
                    return 409, {
                        "error": "Player already drafted by opponent",
                        "duplicateId": pick["id"],
                        "room": _room_compute_view(entry),
                    }
            if payload.get("name"):
                mine["name"] = _room_sanitize_name(payload.get("name"), mine["name"])
            mine["roster"] = next_roster
            if "spin" in payload:
                mine["spin"] = _room_sanitize_spin(payload.get("spin"))
            if "rerollsLeft" in payload:
                try:
                    mine["rerollsLeft"] = max(0, min(3, int(payload.get("rerollsLeft"))))
                except (TypeError, ValueError):
                    pass
            mine["updatedAt"] = now
            return 200, {"ok": True, "room": _room_compute_view(entry)}

        if action in ("update_meta", "rematch"):
            req_tok = str(payload.get("token") or "")
            if not req_tok or (side_a.get("token") != req_tok and side_b.get("token") != req_tok):
                return 403, {"error": "Unauthorized room token"}
            if "fitWeight" in payload:
                try:
                    meta["fitWeight"] = max(0.10, min(0.45, float(payload["fitWeight"])))
                except (TypeError, ValueError):
                    pass
            if payload.get("mode") in ("franchise", "team_year"):
                meta["mode"] = payload["mode"]
            if payload.get("turnMode") in ("simultaneous", "alternating"):
                meta["turnMode"] = payload["turnMode"]
            meta["updatedAt"] = now
            if action == "rematch":
                meta["seed"] = secrets.randbelow(1_000_000_000)
                meta["rematchCount"] = int(meta.get("rematchCount", 0)) + 1
                for s in (side_a, side_b):
                    s["roster"] = [None, None, None, None, None]
                    s["spin"] = None
                    s["rerollsLeft"] = 1
                    s["updatedAt"] = now
            return 200, {"ok": True, "room": _room_compute_view(entry)}

        return 400, {"error": "Unknown action"}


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
        parts = self.path.split("?", 1)
        path_only = parts[0]
        query_str = parts[1] if len(parts) > 1 else ""
        if path_only == "/api/status":
            self._send_json(200, get_full_status())
            return
        if path_only == "/api/room":
            status_code, resp = handle_local_room_api("GET", query_str)
            self._send_json(status_code, resp)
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
        parts = self.path.split("?", 1)
        path_only = parts[0]
        query_str = parts[1] if len(parts) > 1 else ""
        if path_only == "/api/room":
            if not _is_safe_local_origin(self.headers.get("Origin"), PORT):
                self._send_json(403, {"ok": False, "error": "Cross-origin room access blocked"})
                return
            try:
                clen = int(self.headers.get("Content-Length", "0"))
                if clen > 65536:
                    self._send_json(413, {"error": "Payload too large"})
                    return
                raw_body = self.rfile.read(clen) if clen > 0 else b"{}"
                parsed_body = json.loads(raw_body.decode("utf-8"))
            except Exception:
                self._send_json(400, {"error": "Invalid JSON payload"})
                return
            status_code, resp = handle_local_room_api("POST", query_str, parsed_body)
            self._send_json(status_code, resp)
            return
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
