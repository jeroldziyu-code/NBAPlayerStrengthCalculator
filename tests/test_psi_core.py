"""Automated Python Unit, Data Contract & Security Test Suite for NBA PSI v1.4."""

from __future__ import annotations

import json
import math
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT))

import build_psi_database as bpd
import download_data
import io_utils
import launch_calculator as lc


def load_hydrated_db() -> dict:
    """Hydrate database directly from manifest.json + immutable split chunks (zero monolith dependency)."""
    data_dir = ROOT / "app" / "data"
    manifest = json.loads((data_dir / "manifest.json").read_text(encoding="utf-8"))
    chunks = manifest["chunks"]
    db = json.loads((data_dir / chunks["leaderboard"]).read_text(encoding="utf-8"))
    by_id = {p["id"]: p for p in db["players"]}
    for key in ("seasons_modern", "seasons_classic"):
        part = json.loads((data_dir / chunks[key]).read_text(encoding="utf-8"))
        for pid, entry in part.items():
            if pid in by_id:
                by_id[pid].update(entry)
    return db


class TestNameNormalizationAndIO(unittest.TestCase):
    def test_turkish_and_european_transliteration(self):
        self.assertEqual(bpd.norm_name("Ömer Aşık"), "omer asik")
        self.assertEqual(bpd.norm_name("Alperen Şengün"), "alperen sengun")
        self.assertEqual(bpd.norm_name("Nikola Jokić"), "nikola jokic")
        self.assertEqual(bpd.norm_name("Kristaps Porziņģis"), "kristaps porzingis")

    def test_initial_collapse_and_aliases(self):
        self.assertEqual(bpd.norm_name("A.J. Green"), "aj green")
        self.assertEqual(bpd.norm_name("AJ Green"), "aj green")
        self.assertEqual(bpd.norm_name("C.J. McCollum"), "cj mccollum")
        self.assertEqual(bpd.norm_name("Ronald Holland II"), "ron holland")
        self.assertEqual(bpd.norm_name("Micheal Ray Richardson"), "michael ray richardson")
        self.assertEqual(bpd.norm_name("Flip Murray"), "ronald murray")
        self.assertEqual(bpd.norm_name("World B. Free"), "world b free")

    def test_atomic_write_and_os_lock(self):
        with tempfile.TemporaryDirectory() as td:
            p = Path(td) / "sample.json"
            io_utils.atomic_write_json(p, {"ok": True, "n": 42})
            self.assertEqual(json.loads(p.read_text(encoding="utf-8")), {"ok": True, "n": 42})
            # Ensure no leftover .tmp files exist
            leftovers = [x for x in Path(td).iterdir() if x.name.endswith(".tmp")]
            self.assertEqual(leftovers, [])

            lock_path = Path(td) / ".test.lock"
            with io_utils.os_file_lock(lock_path, blocking=False):
                with self.assertRaises(io_utils.SyncLockError):
                    with io_utils.os_file_lock(lock_path, blocking=False):
                        pass


class TestDatabaseContractsAndInvariants(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = load_hydrated_db()
        cls.by_id = {p["id"]: p for p in cls.db["players"]}
        audit_path = ROOT / "data" / "processed" / "build_audit_report.json"
        cls.audit = json.loads(audit_path.read_text(encoding="utf-8"))

    def test_meta_schema_and_franchise_lineage(self):
        meta = self.db["meta"]
        self.assertEqual(len(meta["season_cols"]), 22)
        self.assertEqual(meta["season_cols"][20], "gs")
        self.assertEqual(meta["season_cols"][21], "pos")
        self.assertGreaterEqual(meta["completed_season"], 2026)

        fr_by_id = {f["id"]: f for f in meta["franchises"]}
        self.assertEqual(len(fr_by_id), 30)
        for fid, f in fr_by_id.items():
            self.assertIn(f["conference"], ("E", "W"), f"Missing conference on {fid}")
            self.assertIn(fid, f["codes"], f"Missing self code on {fid}")

        self.assertIn("SEA", fr_by_id["OKC"]["codes"])
        self.assertIn("MNL", fr_by_id["LAL"]["codes"])
        self.assertIn("PHW", fr_by_id["GSW"]["codes"])
        self.assertIn("SFW", fr_by_id["GSW"]["codes"])
        self.assertIn("NJN", fr_by_id["BKN"]["codes"])
        self.assertIn("NYA", fr_by_id["BKN"]["codes"])
        self.assertEqual(fr_by_id["BKN"]["conference"], "E")

    def test_zero_nan_inf_and_unique_ids(self):
        ids = [p["id"] for p in self.db["players"]]
        self.assertEqual(len(ids), len(set(ids)), "Duplicate player IDs found")
        for p in self.db["players"]:
            for s in p["s"]:
                self.assertEqual(len(s), 22, f"Bad season row len on {p['id']}")
                for idx in (12, 13, 14, 15):
                    v = s[idx]
                    self.assertTrue(isinstance(v, (int, float)) and math.isfinite(v), f"Non-finite value on {p['id']}")

    def test_no_split_active_players_and_preset_ids_valid(self):
        self.assertNotIn("live_ajgreen", self.by_id)
        self.assertNotIn("live_ronaldhollandii", self.by_id)
        self.assertIn("greenaj01", self.by_id)
        self.assertIn("hollaro01", self.by_id)
        # Bill Wennington (1996 Bulls preset fix)
        self.assertIn("wennibi01", self.by_id)
        self.assertEqual(self.by_id["wennibi01"]["n"], "Bill Wennington")

    def test_zero_unresolved_curated_honors(self):
        unres = self.audit.get("unresolved_by_source", {})
        curated_sources = {
            "fmvp", "aba_fmvp", "cfmvp", "cup_mvp", "cup_all_tourn", "asg_mvp",
            "aba_asg_mvp", "hustle", "teammate", "sportsmanship", "citizenship",
            "social_justice", "asg_event", "pow_csv", "pow_supp", "pom_verified",
            "dpom", "rom_verified", "nba_75", "nba_50", "extra_2026_awards",
            "extra_2026_shares", "extra_2026_teams",
        }
        for src in curated_sources:
            self.assertEqual(unres.get(src, []), [], f"Unresolved curated honor names in {src}: {unres.get(src)}")

    def test_domain_invariants(self):
        top3 = {self.db["players"][i]["id"] for i in range(3)}
        self.assertEqual(top3, {"jordami01", "jamesle01", "abdulka01"})

        # Context-weighted championship archetypes
        def ring_arch(pid: str, yr: int) -> str:
            for r in self.by_id[pid].get("rm", []):
                if r[0] == yr:
                    return r[2]
            return ""

        self.assertEqual(ring_arch("nowitdi01", 2011), "Solo Carry")
        self.assertEqual(ring_arch("billuch01", 2004), "Ensemble")
        self.assertEqual(ring_arch("duranke01", 2017), "Big Three")
        self.assertEqual(ring_arch("jamesle01", 2012), "Star Duo")

        # 2017 KD has exact gs & pos exported so he starts on 2017 GSW
        kd17 = [s for s in self.by_id["duranke01"]["s"] if s[0] == 2017][0]
        self.assertGreaterEqual(kd17[20], 60)
        self.assertIn(kd17[21], ("SF", "PF"))


class TestLauncherSecurity(unittest.TestCase):
    def test_localhost_origin_guard(self):
        self.assertTrue(lc._is_safe_local_origin(""))
        self.assertTrue(lc._is_safe_local_origin("http://127.0.0.1:8765"))
        self.assertTrue(lc._is_safe_local_origin("http://localhost:8765"))
        self.assertTrue(lc._is_safe_local_origin("http://127.0.0.1:8791", 8791))
        self.assertFalse(lc._is_safe_local_origin("http://127.0.0.1:3000", 8791))
        self.assertFalse(lc._is_safe_local_origin("https://evil.example"))
        self.assertFalse(lc._is_safe_local_origin("https://127.0.0.1.evil.example"))

    def test_download_post_fetch_sha_verification(self):
        import hashlib
        good = b"nba-psi-test-bytes"
        good_sha = hashlib.sha256(good).hexdigest()
        download_data.verify_downloaded_sha(good, good_sha, "sample.csv")
        with self.assertRaises(ValueError):
            download_data.verify_downloaded_sha(b"tampered", good_sha, "sample.csv")

    def test_rfc9110_range_parser(self):
        self.assertEqual(lc._parse_single_range("bytes=0-99", 1000), (0, 99))
        self.assertEqual(lc._parse_single_range("bytes=500-", 1000), (500, 999))
        self.assertEqual(lc._parse_single_range("bytes=-100", 1000), (900, 999))
        self.assertIsNone(lc._parse_single_range("bytes=1200-1300", 1000))
        self.assertIsNone(lc._parse_single_range("bytes=500-400", 1000))


class TestPhase3BundlesAndAssets(unittest.TestCase):
    def test_split_manifest_chunks_and_hashes(self):
        import gzip
        import hashlib

        manifest_path = ROOT / "app" / "data" / "manifest.json"
        self.assertTrue(manifest_path.exists(), "app/data/manifest.json missing")
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        chunks = manifest.get("chunks", {})
        for key in ("leaderboard", "seasons_modern", "seasons_classic"):
            rel = chunks.get(key)
            self.assertTrue(rel, f"Manifest missing chunk {key}")
            fpath = ROOT / "app" / "data" / rel
            self.assertTrue(fpath.exists(), f"Chunk file missing: {fpath}")
            raw = fpath.read_bytes()
            h8 = hashlib.sha256(raw).hexdigest()[:8]
            self.assertIn(f".{h8}.json", fpath.name, f"Content hash mismatch for {fpath.name}")

        lb_bytes = (ROOT / "app" / "data" / chunks["leaderboard"]).read_bytes()
        lb_gz = len(gzip.compress(lb_bytes))
        self.assertLess(lb_gz, 450_000, f"Initial leaderboard chunk gz too large: {lb_gz:,} B")

        lb_data = json.loads(lb_bytes.decode("utf-8"))
        sm_data = json.loads((ROOT / "app" / "data" / chunks["seasons_modern"]).read_text(encoding="utf-8"))
        sc_data = json.loads((ROOT / "app" / "data" / chunks["seasons_classic"]).read_text(encoding="utf-8"))

        self.assertEqual(len(sm_data) + len(sc_data), len(lb_data["players"]))
        self.assertNotIn("s", lb_data["players"][0], "Leaderboard chunk must not embed raw seasons")
        self.assertIn("pa", lb_data["players"][0], "Leaderboard chunk must embed precomputed pa array")
        self.assertIn("tms", lb_data["players"][0], "Leaderboard chunk must embed career teams tms")
        # Canonical benchmark keys must match JS engine.js consumers (prevents cold-boot NaN!)
        for scope_k in ("alltime", "postmerger"):
            b = lb_data["benchmarks"][scope_k]
            for bk in ("maxPeak", "maxCum", "maxMean", "maxAb", "maxHon"):
                self.assertIn(bk, b, f"Missing canonical benchmark key {bk} in {scope_k}")
                self.assertGreater(b[bk], 0.0)

    def test_netlify_headers_last_match_precedence(self):
        toml_txt = (ROOT / "netlify.toml").read_text(encoding="utf-8")
        idx_data = toml_txt.index('for = "/data/*"')
        idx_chunks = toml_txt.index('for = "/data/chunks/*"')
        idx_assets = toml_txt.index('for = "/assets/*"')
        idx_fonts = toml_txt.index('for = "/assets/fonts/*"')
        self.assertLess(idx_data, idx_chunks, "/data/* must precede /data/chunks/* under Netlify last-match-wins")
        self.assertLess(idx_assets, idx_fonts, "/assets/* must precede /assets/fonts/* under Netlify last-match-wins")

    def test_self_hosted_woff2_fonts_valid(self):
        fonts_dir = ROOT / "app" / "assets" / "fonts"
        expected = [
            "barlow-condensed-800.woff2",
            "jetbrains-mono-500.woff2",
            "jetbrains-mono-700.woff2",
        ]
        for fname in expected:
            fp = fonts_dir / fname
            self.assertTrue(fp.exists(), f"Missing self-hosted font {fname}")
            raw = fp.read_bytes()
            self.assertEqual(raw[:4], b"wOF2", f"Invalid WOFF2 magic bytes in {fname}")
            self.assertGreater(len(raw), 10_000)


class TestPhase4ModularityPWAAndI18n(unittest.TestCase):
    def test_psi_core_modular_exports_and_provider_fallback(self):
        import live_nba_sync
        import psi_core

        self.assertEqual(psi_core.norm_name("Alperen Şengün"), "alperen sengun")
        self.assertEqual(psi_core.DEFAULT_WEIGHTS["ability_share"], 0.60)

        class BrokenProvider(psi_core.LiveStatsProvider):
            name = "broken_primary"

            def check_metadata(self):
                raise ConnectionError("Primary mirror unreachable")

            def sync_season_csvs(self, live_season, work_dir, rs_csv, po_csv):
                raise ConnectionError("Unreachable")

        class HealthyFallback(psi_core.LiveStatsProvider):
            name = "healthy_fallback"

            def check_metadata(self):
                return {"live_season": 2027, "season_label": "2026-27", "source_updated_utc": "2026-12-15T00:00:00Z"}

            def sync_season_csvs(self, live_season, work_dir, rs_csv, po_csv):
                return {}

        active_prov, meta = live_nba_sync.resolve_live_provider([BrokenProvider(), HealthyFallback()])
        self.assertEqual(active_prov.name, "healthy_fallback")
        self.assertEqual(meta["live_season"], 2027)

    def test_pwa_sw_manifest_and_headers_contract(self):
        sw_path = ROOT / "app" / "sw.js"
        self.assertTrue(sw_path.exists(), "app/sw.js Service Worker missing")
        sw_txt = sw_path.read_text(encoding="utf-8")
        self.assertIn("/data/chunks/", sw_txt)
        self.assertIn("/assets/fonts/", sw_txt)

        mf = json.loads((ROOT / "app" / "manifest.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual(mf["background_color"], "#F7F6F2")

        toml_txt = (ROOT / "netlify.toml").read_text(encoding="utf-8")
        self.assertIn('for = "/sw.js"', toml_txt)

        for mod_name in ("shareCard.js", "views_dossier.js", "views_whatif.js"):
            self.assertTrue((ROOT / "app" / mod_name).exists(), f"Missing modular Phase 4 file app/{mod_name}")

    def test_bilingual_top100_player_coverage(self):
        import re

        i18n_txt = (ROOT / "app" / "i18n.js").read_text(encoding="utf-8")
        m = re.search(r"export const PLAYER_NAME_ZH = \{([\s\S]*?)\};", i18n_txt)
        self.assertIsNotNone(m, "PLAYER_NAME_ZH block not found")
        block = m.group(1)
        keys = set(re.findall(r"""(?:['"]([^'"]+)['"]|"([^"]+)")\s*:""", block))
        # Parse cleanly by matching full single- or double-quoted JS object keys
        single_keys = re.findall(r"^\s*'((?:\\'|[^'])+)'\s*:", block, re.M)
        double_keys = re.findall(r'^\s*"([^"]+)"\s*:', block, re.M)
        have = {k.replace("\\'", "'") for k in single_keys} | set(double_keys)
        self.assertGreaterEqual(len(have), 250, f"Expected >=250 Chinese player names, got {len(have)}")

        db = load_hydrated_db()
        top100 = sorted(db["players"], key=lambda p: p["r"])[:100]
        missing_top100 = [p["n"] for p in top100 if p["n"] not in have]
        self.assertEqual(missing_top100, [], f"Top-100 players missing Chinese names: {missing_top100[:10]}")
        self.assertGreaterEqual(len(have), 320, f"Expected >=320 v1.5 Chinese names, got {len(have)}")
        for extra_name in ("Wilson Chandler", "Lou Williams", "Jamal Crawford"):
            self.assertIn(extra_name, have, f"Missing 6MOY/role-player Chinese name: {extra_name}")


class TestV15HardeningAndContracts(unittest.TestCase):
    def test_v15_package_import_from_repo_root(self):
        import subprocess
        cmd = [
            sys.executable,
            "-c",
            "import scripts.psi_core as pc; from scripts.psi_core.io_utils import atomic_write_json; print(pc.norm_name('Nikola Jokić'))",
        ]
        res = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True, check=False)
        self.assertEqual(res.returncode, 0, f"Package import failed: {res.stderr}")
        self.assertEqual(res.stdout.strip(), "nikola jokic")

    def test_v15_sw_hardening_en_poster_and_adr_v2(self):
        sw_txt = (ROOT / "app" / "sw.js").read_text(encoding="utf-8")
        self.assertIn("pruneStaleDataChunks", sw_txt)
        self.assertIn("event.waitUntil", sw_txt)
        self.assertIn("./router.js", sw_txt)

        poster_en = ROOT / "app" / "assets" / "psi_v14_explainer_poster_en.svg"
        self.assertTrue(poster_en.exists(), "Missing EN-only video poster SVG")
        self.assertTrue(poster_en.read_text(encoding="utf-8").lstrip().startswith("<svg"))

        adr_fn = (ROOT / "docs" / "adr" / "data-proxy.netlify-function.mjs.example").read_text(encoding="utf-8")
        self.assertIn("path: '/data/*'", adr_fn)
        self.assertIn("type: 'stream'", adr_fn)

        cc_txt = (ROOT / "app" / "workers" / "computeClient.js").read_text(encoding="utf-8")
        self.assertNotIn("psi_database.json", cc_txt, "Dead monolithic psi_database.json reference still in computeClient.js")

        app_txt = (ROOT / "app" / "app.js").read_text(encoding="utf-8")
        self.assertNotIn("psi_database.json", app_txt, "Dead monolithic psi_database.json reference still in app.js")

    def test_v15_swar_provider_deterministic_probe_and_def_ws(self):
        from unittest import mock
        import psi_core.providers as prov_mod

        p = prov_mod.SwarNbaApiProvider()
        fake_probe = {
            "reachable": True,
            "game_date": "2026-12-15",
            "final_games": 7,
            "in_progress_games": 0,
        }
        with mock.patch.object(prov_mod, "probe_direct_nba_cdn", return_value=fake_probe):
            meta1 = p.check_metadata()
            meta2 = p.check_metadata()
        self.assertEqual(meta1["source_updated_utc"], "2026-12-15#finals=7")
        self.assertEqual(meta1["source_updated_utc"], meta2["source_updated_utc"])

        prov_src = (ROOT / "scripts" / "psi_core" / "providers.py").read_text(encoding="utf-8")
        self.assertIn('"Defense"', prov_src, "SwarNbaApiProvider must fetch Defense measure for DEF_WS")


class TestV20IntelligenceLabContracts(unittest.TestCase):
    def test_v20_intelligence_json_artifacts_and_calibration(self):
        aging_path = ROOT / "app" / "data" / "aging_curves.json"
        pulse_path = ROOT / "app" / "data" / "live_pulse.json"
        self.assertTrue(aging_path.exists(), "Missing app/data/aging_curves.json")
        self.assertTrue(pulse_path.exists(), "Missing app/data/live_pulse.json")

        aging = json.loads(aging_path.read_text(encoding="utf-8"))
        self.assertEqual(len(aging["overall"]), 20)
        for tier in ("superstar", "allstar", "starter", "role"):
            self.assertIn(tier, aging["tiers"])
            self.assertEqual(len(aging["tiers"][tier]), 20)
        # Year 1->2 superstars should show empirical positive progression
        self.assertGreater(aging["tiers"]["superstar"]["1"]["p50"], 0.1)

        pulse = json.loads(pulse_path.read_text(encoding="utf-8"))
        self.assertEqual(len(pulse["mvp_ladder"]), 15)
        self.assertEqual(len(pulse["dpoy_ladder"]), 12)
        self.assertEqual(len(pulse["all_nba"]), 15)
        self.assertEqual(len(pulse["title_equity"]), 30)
        self.assertGreaterEqual(len(pulse["milestones"]), 8)
        tot_title_pct = sum(t["title_pct"] for t in pulse["title_equity"])
        self.assertAlmostEqual(tot_title_pct, 100.0, delta=1.5)

    def test_v20_sibling_lab_files_and_crosslink(self):
        # Unified v3.0: All Intelligence Lab modules promoted to root `app/`, while `app/lab/` is a CSP-safe trampoline
        app_dir = ROOT / "app"
        promoted = [
            "styles_pillars.css", "dataStore.js", "fitEngine.js",
            "views_pulse.js", "views_archive.js", "views_compare_ext.js",
            "views_draft.js", "views_gm.js", "views_essays.js",
            "sharePrimitives.js", "shareLab.js",
        ]
        for fname in promoted:
            self.assertTrue((app_dir / fname).exists(), f"Missing unified v3.0 module app/{fname}")

        lab_dir = app_dir / "lab"
        self.assertTrue((lab_dir / "index.html").exists(), "Missing /lab/index.html trampoline")
        self.assertTrue((lab_dir / "redirect.js").exists(), "Missing /lab/redirect.js trampoline")
        lab_files = sorted(p.name for p in lab_dir.iterdir() if p.is_file())
        self.assertEqual(lab_files, ["index.html", "redirect.js"], f"Stale files left in app/lab/: {lab_files}")

        calc_html = (app_dir / "index.html").read_text(encoding="utf-8")
        for pillar in ("rankings", "live", "compare", "arena", "studio"):
            self.assertIn(f'data-pillar="{pillar}"', calc_html, f"Missing unified pillar tab: {pillar}")

        wf_yml = (ROOT / ".github" / "workflows" / "sync-nba-live.yml").read_text(encoding="utf-8")
        self.assertIn("app/data/live_pulse.json", wf_yml)
        self.assertIn("app/data/aging_curves.json", wf_yml)


class TestV21SpinDraftPkAndRoomApi(unittest.TestCase):
    def test_v21_files_and_netlify_blobs_contract(self):
        self.assertTrue((ROOT / "app" / "fitEngine.js").exists())
        self.assertTrue((ROOT / "app" / "views_draft.js").exists())

        pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
        self.assertIn("@netlify/blobs", pkg.get("dependencies", {}))

        toml_txt = (ROOT / "netlify.toml").read_text(encoding="utf-8")
        self.assertIn("[functions]", toml_txt)
        self.assertIn('directory = "netlify/functions"', toml_txt)

        fn_txt = (ROOT / "netlify" / "functions" / "room.mjs").read_text(encoding="utf-8")
        self.assertIn("consistency: 'strong'", fn_txt)
        self.assertIn("path: '/api/room'", fn_txt)
        self.assertIn("onlyIfNew: true", fn_txt)
        self.assertIn("onlyIfMatch", fn_txt)
        self.assertIn("timingSafeEqual", fn_txt)
        self.assertIn("psi-draft-rooms-preview", fn_txt)
        self.assertIn("409", fn_txt)

    def test_v21_local_room_api_full_lifecycle(self):
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        import launch_calculator as lc

        # 1. Health check
        st, res = lc.handle_local_room_api("GET", "")
        self.assertEqual(st, 200)
        self.assertTrue(res["ok"] and res["available"])

        # 2. Create room
        st, created = lc.handle_local_room_api("POST", "", {
            "action": "create", "mode": "franchise", "turnMode": "simultaneous", "fitWeight": 0.30, "name": "HostZiyu"
        })
        self.assertEqual(st, 200)
        code = created["code"]
        tok_a = created["token"]
        self.assertEqual(created["side"], "A")
        self.assertEqual(len(code), 4)
        self.assertAlmostEqual(created["room"]["fitWeight"], 0.30, places=2)

        # 3. Join as Player B, then third client becomes spectator
        st, joined_b = lc.handle_local_room_api("POST", "", {"action": "join", "code": code, "name": "FriendB"})
        self.assertEqual(st, 200)
        self.assertEqual(joined_b["side"], "B")
        tok_b = joined_b["token"]
        self.assertTrue(joined_b["room"]["sideB"]["joined"])

        st, spec = lc.handle_local_room_api("POST", "", {"action": "join", "code": code})
        self.assertEqual(st, 200)
        self.assertEqual(spec["side"], "spectator")

        # 4. Player A drafts MJ -> succeeds; Player B tries duplicate MJ -> 409 conflict!
        st, sync_a = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": tok_a,
            "roster": [None, {"id": "jordami01", "ver": 1996, "tm": "CHI"}, None, None, None],
        })
        self.assertEqual(st, 200)
        self.assertEqual(sync_a["room"]["sideA"]["roster"][1]["id"], "jordami01")

        st, dup_b = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": tok_b,
            "roster": [None, {"id": "jordami01", "ver": 1991, "tm": "CHI"}, None, None, None],
        })
        self.assertEqual(st, 409)
        self.assertEqual(dup_b["duplicateId"], "jordami01")

        # 5. Unauthorized token rejected with 403
        st, _ = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": "badtoken",
            "roster": [{"id": "curryst01", "ver": 2016, "tm": "GSW"}, None, None, None, None],
        })
        self.assertEqual(st, 403)

        # 6. Player B drafts unique Curry -> 200; GET reflects both sides
        st, _ = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": tok_b,
            "roster": [{"id": "curryst01", "ver": 2016, "tm": "GSW"}, None, None, None, None],
        })
        self.assertEqual(st, 200)
        st, snap = lc.handle_local_room_api("GET", f"code={code}")
        self.assertEqual(st, 200)
        self.assertEqual(snap["room"]["sideA"]["roster"][1]["id"], "jordami01")
        self.assertEqual(snap["room"]["sideB"]["roster"][0]["id"], "curryst01")

        # 7. Mid-draft rematch blocked (409); after both complete 5/5 -> rematch succeeds (200)!
        st, mid_rem = lc.handle_local_room_api("POST", "", {"action": "rematch", "code": code, "token": tok_a})
        self.assertEqual(st, 409)
        fill_a = [
            {"id": "jordami01", "ver": 1996, "tm": "CHI"},
            {"id": "pippesc01", "ver": 1996, "tm": "CHI"},
            {"id": "rodmade01", "ver": 1996, "tm": "CHI"},
            {"id": "kerrst01", "ver": 1996, "tm": "CHI"},
            {"id": "harpero01", "ver": 1996, "tm": "CHI"},
        ]
        fill_b = [
            {"id": "curryst01", "ver": 2016, "tm": "GSW"},
            {"id": "thompkl01", "ver": 2016, "tm": "GSW"},
            {"id": "greendr01", "ver": 2016, "tm": "GSW"},
            {"id": "iguodan01", "ver": 2016, "tm": "GSW"},
            {"id": "bogutan01", "ver": 2016, "tm": "GSW"},
        ]
        # Add remaining 4 slots monotonically one by one
        cur_a = [None, {"id": "jordami01", "ver": 1996, "tm": "CHI"}, None, None, None]
        cur_b = [{"id": "curryst01", "ver": 2016, "tm": "GSW"}, None, None, None, None]
        for idx, pick in [(0, fill_a[1]), (2, fill_a[2]), (3, fill_a[3]), (4, fill_a[4])]:
            cur_a[idx] = pick
            st, _ = lc.handle_local_room_api("POST", "", {"action": "sync_side", "code": code, "token": tok_a, "roster": cur_a})
            self.assertEqual(st, 200)
        for idx, pick in [(1, fill_b[1]), (2, fill_b[2]), (3, fill_b[3]), (4, fill_b[4])]:
            cur_b[idx] = pick
            st, _ = lc.handle_local_room_api("POST", "", {"action": "sync_side", "code": code, "token": tok_b, "roster": cur_b})
            self.assertEqual(st, 200)

        st, rem = lc.handle_local_room_api("POST", "", {"action": "rematch", "code": code, "token": tok_a})
        self.assertEqual(st, 200)
        self.assertEqual(rem["room"]["rematchCount"], 1)
        self.assertEqual(rem["room"]["sideA"]["roster"], [None, None, None, None, None])
        self.assertEqual(rem["room"]["sideB"]["roster"], [None, None, None, None, None])


class TestV22HardeningAndAdversarialGuards(unittest.TestCase):
    def test_v22_room_adversarial_bypasses_blocked(self):
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        import launch_calculator as lc

        # 1. XSS nickname stripped + NaN fitWeight sanitized
        st, created = lc.handle_local_room_api("POST", "", {
            "action": "create",
            "mode": "franchise",
            "turnMode": "alternating",
            "fitWeight": float("nan"),
            "name": "<svg/onload=alert(1)>",
        })
        self.assertEqual(st, 200)
        code, tok_a = created["code"], created["token"]
        self.assertNotIn("<", created["room"]["sideA"]["name"])
        self.assertNotIn(">", created["room"]["sideA"]["name"])
        self.assertAlmostEqual(created["room"]["fitWeight"], 0.28, places=2)

        st, joined = lc.handle_local_room_api("POST", "", {"action": "join", "code": code, "name": "<b>B</b>"})
        self.assertEqual(st, 200)
        tok_b = joined["token"]
        self.assertNotIn("<", joined["room"]["sideB"]["name"])

        # 2. Out-of-turn draft in alternating mode blocked (409)
        st, bad_turn = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": tok_b,
            "roster": [{"id": "curryst01", "ver": 2016, "tm": "GSW"}, None, None, None, None],
        })
        self.assertEqual(st, 409)

        # 3. 5x identical player intra-roster duplicate blocked (400)
        st, dup_self = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": tok_a,
            "roster": [{"id": "jamesle01", "ver": 2013, "tm": "MIA"}] * 5,
        })
        self.assertEqual(st, 400)

        # 4. Forged rerollsLeft=3 clamped to <=1
        st, ok_a = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": tok_a,
            "roster": [{"id": "jamesle01", "ver": 2013, "tm": "MIA"}, None, None, None, None],
            "rerollsLeft": 3,
        })
        self.assertEqual(st, 200)
        self.assertLessEqual(ok_a["room"]["sideA"]["rerollsLeft"], 1)

        # 5. Locked-slot overwrite blocked (409)
        st, tamper = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": tok_a,
            "roster": [{"id": "jordami01", "ver": 1996, "tm": "CHI"}, None, None, None, None],
        })
        self.assertEqual(st, 409)

        # 6. update_meta syncs ruleset + GET ?since= fast-path returns unchanged=True
        st, upd = lc.handle_local_room_api("POST", "", {
            "action": "update_meta", "code": code, "token": tok_a,
            "ruleset": "pace2020s", "fitWeight": "bad",
        })
        self.assertEqual(st, 200)
        self.assertEqual(upd["room"]["ruleset"], "pace2020s")
        self.assertAlmostEqual(upd["room"]["fitWeight"], 0.28, places=2)
        ts = upd["room"]["updatedAt"]
        st, unch = lc.handle_local_room_api("GET", f"code={code}&since={ts}")
        self.assertEqual(st, 200)
        self.assertTrue(unch.get("unchanged"))

    def test_v22_intelligence_midseason_slash_trade_and_packaging_hygiene(self):
        from scripts.psi_core.intelligence import compute_live_pulse

        franchises = [
            {"id": "MIA", "name": "Miami Heat", "codes": ["MIA"], "conference": "E"},
            {"id": "DET", "name": "Detroit Pistons", "codes": ["DET"], "conference": "E"},
            {"id": "LAL", "name": "Los Angeles Lakers", "codes": ["LAL"], "conference": "W"},
        ]
        synth_players = [
            {
                "id": "trade01", "name": "Traded Star", "pos": "F", "act": 1,
                "seasons": [{"y": 2027, "tm": "MIA/DET", "g": 45, "gs": 45, "mp": 1550, "ppg": 26.0, "rpg": 7.0, "apg": 6.0, "rts": 4.2, "rs_z": 2.4, "a": 2.4, "dims": [2.2, 1.1, 1.5, 2.0, 0.8]}],
            },
        ]
        pulse = compute_live_pulse(synth_players, {"trade01": (30, 52.0)}, franchises, {"season": 2027, "completed_games": 500}, n_sims=20)
        self.assertEqual(pulse["mvp_ladder"][0]["tm"], "DET")
        det_row = [t for t in pulse["title_equity"] if t["tm"] == "DET"][0]
        mia_row = [t for t in pulse["title_equity"] if t["tm"] == "MIA"][0]
        self.assertGreater(det_row["net_rtg"], mia_row["net_rtg"])
        self.assertEqual(det_row["stars"][0]["id"], "trade01")

        self.assertIn("node_modules/", (ROOT / ".gitignore").read_text(encoding="utf-8"))
        self.assertIn('for = "/lab/index.html"', (ROOT / "netlify.toml").read_text(encoding="utf-8"))
        self.assertIn("./lab/index.html", (ROOT / "app" / "sw.js").read_text(encoding="utf-8"))
        self.assertIn("Content-Security-Policy", (ROOT / "launch_calculator.py").read_text(encoding="utf-8"))


class TestV23RealPlayerHeadshots(unittest.TestCase):
    def test_v23_verified_registry_chunks_and_csp_parity(self):
        cfg_path = ROOT / "data" / "config" / "nba_headshots_verified.json"
        self.assertTrue(cfg_path.exists(), "Missing nba_headshots_verified.json")
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
        vmap = cfg.get("verified_nba_ids", {})
        self.assertGreaterEqual(len(vmap), 1800)
        # Verified real NBA CDN portraits
        self.assertEqual(vmap.get("jordami01"), 893)
        self.assertEqual(vmap.get("jamesle01"), 2544)
        self.assertEqual(vmap.get("jokicni01"), 203999)
        self.assertEqual(vmap.get("wembavi01"), 1641705)
        self.assertEqual(vmap.get("mikange01"), 600012)
        self.assertEqual(vmap.get("hollaro01"), 1641842)
        self.assertEqual(vmap.get("greenaj01"), 1631260)
        # Confirmed 4937-byte gray NBA CDN silhouettes MUST be omitted so they route straight to BBRef!
        for sil_id in ("ewingpa01", "kiddja01", "scotttr01", "balad01"):
            self.assertNotIn(sil_id, vmap, f"{sil_id} must be excluded from NBA CDN registry to avoid gray silhouette")

        # Leaderboard chunk & live_pulse.json carry `nid`
        mf = json.loads((ROOT / "app" / "data" / "manifest.json").read_text(encoding="utf-8"))
        lb = json.loads((ROOT / "app" / "data" / mf["chunks"]["leaderboard"]).read_text(encoding="utf-8"))
        by_id = {p["id"]: p for p in lb["players"]}
        self.assertEqual(by_id["jordami01"].get("nid"), 893)
        self.assertEqual(by_id["jamesle01"].get("nid"), 2544)
        self.assertNotIn("nid", by_id["ewingpa01"])
        self.assertNotIn("nid", by_id["kiddja01"])

        pulse = json.loads((ROOT / "app" / "data" / "live_pulse.json").read_text(encoding="utf-8"))
        self.assertTrue(pulse["mvp_ladder"][0].get("nid"), "Top live MVP candidate missing nid for fast Stage-1 render")

        # CSP allowlist parity across Netlify & local Python server + SW precache
        for rel in ("netlify.toml", "launch_calculator.py"):
            txt = (ROOT / rel).read_text(encoding="utf-8")
            for host in ("https://cdn.nba.com", "https://ak-static.cms.nba.com", "https://www.basketball-reference.com"):
                self.assertIn(host, txt, f"{rel} missing {host} in CSP img-src")
        self.assertIn("./headshots.js", (ROOT / "app" / "sw.js").read_text(encoding="utf-8"))

    def test_v24_exhaustive_seasonal_and_pre2016_headshot_matrix(self):
        seas_cfg_path = ROOT / "data" / "config" / "nba_headshots_seasonal_verified.json"
        self.assertTrue(seas_cfg_path.exists(), "Missing nba_headshots_seasonal_verified.json")
        scfg = json.loads(seas_cfg_path.read_text(encoding="utf-8"))
        self.assertGreaterEqual(scfg.get("players_verified", 0), 1500)
        self.assertGreaterEqual(scfg.get("tuples_verified", 0), 6500)
        self.assertIn("16OKC", scfg["players"]["duranke01"]["s"])
        self.assertIn("25BKN", scfg["players"]["cuiyo01"]["s"])

        mf = json.loads((ROOT / "app" / "data" / "manifest.json").read_text(encoding="utf-8"))
        self.assertIn("headshots", mf["chunks"], "manifest.json missing headshots matrix chunk")
        hm = json.loads((ROOT / "app" / "data" / mf["chunks"]["headshots"]).read_text(encoding="utf-8"))
        pmap = hm.get("p", {})
        self.assertGreaterEqual(len(pmap), 1600)

        # Retired multi-team legend (Shaquille O'Neal): BOS/CLE/MIA/PHX self-hosted WebPs + LAL live NBA CDN!
        shaq_h = pmap.get("onealsh01", {}).get("h", [])
        for tm in ("BOS", "CLE", "MIA", "PHX"):
            self.assertIn(tm, shaq_h, f"Shaq missing verified self-hosted {tm}.webp portrait")
            p_file = ROOT / "app" / "assets" / "portraits" / "onealsh01" / f"{tm}.webp"
            self.assertTrue(p_file.exists() and p_file.stat().st_size > 500, f"Invalid {p_file}")

        # Pre-2016 multi-team legends & journeyman / obscure tail role players (down to rank #5,474!)
        self.assertIn("MIA", pmap.get("jamesle01", {}).get("h", []))
        self.assertIn("BOS", pmap.get("garneke01", {}).get("h", []))
        self.assertIn("BKN", pmap.get("garneke01", {}).get("h", []))
        for tm in ("LAC", "LAL", "ORL", "PHX"):
            self.assertIn(tm, pmap.get("barnema02", {}).get("h", []), f"Matt Barnes missing {tm}")
        for tm in ("DAL", "GSW", "LAL", "OKC"):
            self.assertIn(tm, pmap.get("fishede01", {}).get("h", []), f"Derek Fisher missing {tm}")
        for tm in ("LAL", "SAS"):
            self.assertIn(tm, pmap.get("horryro01", {}).get("h", []), f"Robert Horry missing {tm}")
        self.assertIn("MIA", pmap.get("allenra02", {}).get("h", []))
        self.assertIn("BOS", pmap.get("allenra02", {}).get("h", []))
        self.assertIn("LAL", pmap.get("nashst01", {}).get("h", []))
        self.assertIn("PHX", pmap.get("nashst01", {}).get("h", []))
        self.assertIn("LAL", pmap.get("parkesm01", {}).get("h", []))
        self.assertIn("GSW", pmap.get("blakest01", {}).get("h", []))
        self.assertIn("WAS", pmap.get("stevede01", {}).get("h", []))
        total_local_h = sum(len(v.get("h", [])) for v in pmap.values())
        self.assertGreaterEqual(total_local_h, 1850, f"Expected >= 1850 self-hosted portraits, got {total_local_h}")

        # Service Worker caches /assets/portraits/ immutably
        sw_txt = (ROOT / "app" / "sw.js").read_text(encoding="utf-8")
        self.assertIn("/assets/portraits/", sw_txt)


class TestV30PlatformUnification(unittest.TestCase):
    def test_v30_sw_precache_manifest_integrity(self):
        import re
        sw_txt = (ROOT / "app" / "sw.js").read_text(encoding="utf-8")
        m = re.search(r"const APP_SHELL_URLS = \[(.*?)\];", sw_txt, re.S)
        self.assertIsNotNone(m, "APP_SHELL_URLS block missing in app/sw.js")
        urls = re.findall(r"'([^']+)'", m.group(1))
        self.assertGreaterEqual(len(urls), 28)
        for u in urls:
            rel = u.lstrip("./")
            if not rel or rel.endswith("/"):
                rel = rel + "index.html"
            target = ROOT / "app" / rel
            self.assertTrue(target.exists(), f"sw.js precache references missing file: {u} -> {target}")

    def test_v30_csp_safe_lab_trampoline_and_netlify_headers(self):
        import re
        for html_rel in ("app/index.html", "app/lab/index.html"):
            html = (ROOT / html_rel).read_text(encoding="utf-8")
            # Zero inline <script> blocks (every <script> tag must have src= attribute)
            for tag in re.findall(r"<script\b[^>]*>", html, re.I):
                self.assertIn("src=", tag.lower(), f"CSP violation: inline <script> in {html_rel}: {tag}")

        lab_html = (ROOT / "app" / "lab" / "index.html").read_text(encoding="utf-8")
        self.assertLess(len(lab_html), 600, "app/lab/index.html trampoline should stay lean (<600 B)")
        self.assertIn('src="./redirect.js"', lab_html)

        redir_js = (ROOT / "app" / "lab" / "redirect.js").read_text(encoding="utf-8")
        for token in ("window.location.search", "window.location.replace", "room", "chal", "ptab", "arena", "live"):
            self.assertIn(token, redir_js, f"app/lab/redirect.js missing {token}")

        toml_txt = (ROOT / "netlify.toml").read_text(encoding="utf-8")
        self.assertIn('for = "/lab/redirect.js"', toml_txt)
        self.assertIn('for = "/assets/portraits/*"', toml_txt)
        # Netlify last-match-wins: /assets/portraits/* MUST appear after /assets/*
        self.assertGreater(toml_txt.index('for = "/assets/portraits/*"'), toml_txt.index('for = "/assets/*"'))

        web_mf = json.loads((ROOT / "app" / "manifest.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual(web_mf.get("name"), "NBA PSI")
        self.assertEqual(web_mf.get("short_name"), "NBA PSI")

    def test_v30_top_active_2026_27_local_webp_cache(self):
        mf = json.loads((ROOT / "app" / "data" / "manifest.json").read_text(encoding="utf-8"))
        hm = json.loads((ROOT / "app" / "data" / mf["chunks"]["headshots"]).read_text(encoding="utf-8"))
        pmap = hm.get("p", {})
        for pid in ("wembavi01", "doncilu01", "antetgi01", "jokicni01", "flaggco01"):
            tms = pmap.get(pid, {}).get("h", [])
            self.assertTrue(len(tms) >= 1, f"Active 2026-27 star {pid} missing cached local WebP in headshots matrix")
            webp_path = ROOT / "app" / "assets" / "portraits" / pid / f"{tms[0]}.webp"
            self.assertTrue(webp_path.exists() and webp_path.stat().st_size > 1500, f"Invalid WebP {webp_path}")

    def test_v31_room_slot_swap_and_team_year_rerolls(self):
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        import launch_calculator as lc

        # 1. team_year rooms start with 2 rerolls per side
        st, created = lc.handle_local_room_api("POST", "", {
            "action": "create",
            "mode": "team_year",
            "turnMode": "simultaneous",
            "name": "SwapTesterA",
        })
        self.assertEqual(st, 200)
        code, tok_a = created["code"], created["token"]
        self.assertEqual(created["room"]["sideA"]["rerollsLeft"], 2)
        self.assertEqual(created["room"]["sideB"]["rerollsLeft"], 2)

        # 2. Draft Curry into C (slot 4) and Shaq into PG (slot 0), then swap PG <-> C (monotonic player-set preserved -> 200!)
        st, _ = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": tok_a,
            "roster": [None, None, None, None, {"id": "curryst01", "ver": 2016, "tm": "GSW"}],
        })
        self.assertEqual(st, 200)
        st, _ = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": tok_a,
            "roster": [{"id": "onealsh01", "ver": 2000, "tm": "LAL"}, None, None, None, {"id": "curryst01", "ver": 2016, "tm": "GSW"}],
        })
        self.assertEqual(st, 200)
        st, swapped = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": tok_a,
            "roster": [{"id": "curryst01", "ver": 2016, "tm": "GSW"}, None, None, None, {"id": "onealsh01", "ver": 2000, "tm": "LAL"}],
        })
        self.assertEqual(st, 200)
        self.assertEqual(swapped["room"]["sideA"]["roster"][0]["id"], "curryst01")
        self.assertEqual(swapped["room"]["sideA"]["roster"][4]["id"], "onealsh01")

        # 3. Replacing an already-drafted player with a different player is STILL blocked (409)!
        st, blocked = lc.handle_local_room_api("POST", "", {
            "action": "sync_side", "code": code, "token": tok_a,
            "roster": [{"id": "jordami01", "ver": 1996, "tm": "CHI"}, None, None, None, {"id": "onealsh01", "ver": 2000, "tm": "LAL"}],
        })
        self.assertEqual(st, 409)

    def test_v40_room_8man_roster_and_bench_swap(self):
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        import launch_calculator as lc

        st, created = lc.handle_local_room_api("POST", "", {
            "action": "create",
            "mode": "franchise",
            "rosterSize": 8,
            "turnMode": "simultaneous",
            "name": "CoachA",
        })
        self.assertEqual(st, 200)
        code, tok_a = created["code"], created["token"]
        self.assertEqual(created["room"]["rosterSize"], 8)
        self.assertEqual(len(created["room"]["sideA"]["roster"]), 8)
        self.assertEqual(created["room"]["sideA"]["rerollsLeft"], 2)

        # Draft PG (slot 0) and 6TH bench (slot 5), then swap starter <-> bench (0 <-> 5) -> 200!
        r1 = [{"id": "curryst01", "ver": 2016, "tm": "GSW"}, None, None, None, None, None, None, None]
        st, _ = lc.handle_local_room_api("POST", "", {"action": "sync_side", "code": code, "token": tok_a, "roster": r1})
        self.assertEqual(st, 200)
        r2 = [{"id": "curryst01", "ver": 2016, "tm": "GSW"}, None, None, None, None, {"id": "ginobma01", "ver": 2008, "tm": "SAS"}, None, None]
        st, _ = lc.handle_local_room_api("POST", "", {"action": "sync_side", "code": code, "token": tok_a, "roster": r2})
        self.assertEqual(st, 200)
        r_swapped = [{"id": "ginobma01", "ver": 2008, "tm": "SAS"}, None, None, None, None, {"id": "curryst01", "ver": 2016, "tm": "GSW"}, None, None]
        st, sw = lc.handle_local_room_api("POST", "", {"action": "sync_side", "code": code, "token": tok_a, "roster": r_swapped})
        self.assertEqual(st, 200)
        self.assertEqual(sw["room"]["sideA"]["roster"][0]["id"], "ginobma01")
        self.assertEqual(sw["room"]["sideA"]["roster"][5]["id"], "curryst01")

    def test_v41_hardcoded_player_ids_and_team_logo_assets(self):
        import re
        mf = json.loads((ROOT / "app" / "data" / "manifest.json").read_text(encoding="utf-8"))
        lb = json.loads((ROOT / "app" / "data" / mf["chunks"]["leaderboard"]).read_text(encoding="utf-8"))
        valid_ids = {p["id"] for p in lb["players"]}

        # 1. Every single hardcoded player ID in fitEngine.js and pbpEngine.js MUST exist in leaderboard.json!
        pid_pat = re.compile(r"\b([a-z]{3,9}0\d)\b")
        for fname in ("fitEngine.js", "pbpEngine.js"):
            src = (ROOT / "app" / fname).read_text(encoding="utf-8")
            block_src = src[:9500]
            found = set(pid_pat.findall(block_src))
            self.assertGreaterEqual(len(found), 45, f"Expected >= 45 curated player IDs in {fname}")
            missing = sorted(pid for pid in found if pid not in valid_ids)
            self.assertEqual(missing, [], f"Invalid/typo player IDs found in app/{fname}: {missing}")

        # 2. All 126 team logo files referenced in app/teamLogos.js exist on disk and are non-empty!
        tl_src = (ROOT / "app" / "teamLogos.js").read_text(encoding="utf-8")
        logo_files = set(re.findall(r"'([A-Z0-9_]+\.(?:svg|png))'", tl_src))
        self.assertGreaterEqual(len(logo_files), 120, f"Expected >= 120 logo files, got {len(logo_files)}")
        logos_dir = ROOT / "app" / "assets" / "logos"
        for lf in sorted(logo_files):
            fp = logos_dir / lf
            self.assertTrue(fp.exists() and fp.stat().st_size > 200, f"Missing or corrupt team logo: {fp}")
        # Key modern + historical predecessor logos explicitly verified
        for key_file in ("OKC.svg", "SEA.png", "SEA_79.png", "MEM.svg", "VAN.png", "BKN.svg", "NJN.png", "NYA.png", "CHA.svg", "CHA_BOBCATS.png", "CHH.png", "WAS.svg", "WSB.png", "LAL.svg", "MNL.png", "PHI.svg", "SYR.png"):
            self.assertTrue((logos_dir / key_file).exists(), f"Missing required modern/historical logo {key_file}")

        # 3. SW & Netlify immutable cache wiring for /assets/logos/* and ./teamLogos.js
        sw_txt = (ROOT / "app" / "sw.js").read_text(encoding="utf-8")
        self.assertIn("./teamLogos.js", sw_txt)
        self.assertIn("/assets/logos/", sw_txt)
        toml_txt = (ROOT / "netlify.toml").read_text(encoding="utf-8")
        self.assertIn('for = "/assets/logos/*"', toml_txt)

    def test_v50_game_feel_modules_sw_precache_and_csp(self):
        # 1. All v5.0 game-feel assets exist on disk and are precached in sw.js
        sw_txt = (ROOT / "app" / "sw.js").read_text(encoding="utf-8")
        for rel in ("styles_game.css", "gameAudio.js", "gameFx.js", "simcastCourt.js"):
            fp = ROOT / "app" / rel
            self.assertTrue(fp.exists() and fp.stat().st_size > 1000, f"Missing or tiny v5.0 asset: {fp}")
            self.assertIn(f"./{rel}", sw_txt, f"Missing ./{rel} in sw.js APP_SHELL_URLS")

        # 2. index.html links styles_game.css & exposes #btn-sfx-toggle with zero inline handlers (CSP strict)
        idx_txt = (ROOT / "app" / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="styles_game.css"', idx_txt)
        self.assertIn('id="btn-sfx-toggle"', idx_txt)
        for fname in ("gameAudio.js", "gameFx.js", "simcastCourt.js", "views_draft.js", "views_broadcast.js"):
            src = (ROOT / "app" / fname).read_text(encoding="utf-8")
            self.assertNotIn("onclick=", src.lower(), f"CSP violation: inline onclick= in {fname}")
            self.assertNotIn("onerror=", src.lower(), f"CSP violation: inline onerror= in {fname}")

    def test_v60_blender_glb_models_threejs_vendor_and_game_textures(self):
        # 1. All 3 Blender 5.2 GLB models exist and begin with valid glTF 2.0 binary magic header (`glTF`)
        models_dir = ROOT / "app" / "assets" / "models"
        for mname in ("pro_basketball.glb", "nba_hoop.glb", "larry_trophy.glb"):
            fp = models_dir / mname
            self.assertTrue(fp.exists() and fp.stat().st_size > 10000, f"Missing/corrupt Blender GLB: {fp}")
            self.assertEqual(fp.read_bytes()[:4], b"glTF", f"Invalid GLB binary header in {mname}")

        # 2. Bespoke Nano Banana & procedural WebP game textures exist
        game_dir = ROOT / "app" / "assets" / "game"
        for gname in ("hardwood_maple.webp", "pack_foil_full.webp", "pack_foil_top.webp", "pack_foil_body.webp", "foil_darkmatter.webp", "foil_opal.webp"):
            fp = game_dir / gname
            self.assertTrue(fp.exists() and fp.stat().st_size > 4000, f"Missing/tiny game texture: {fp}")

        # 3. Self-hosted Three.js r169 vendor files exist with zero external bare `'three'` imports
        vdir = ROOT / "app" / "vendor" / "three"
        for vf in ("three.module.min.js", "GLTFLoader.js", "BufferGeometryUtils.js"):
            fp = vdir / vf
            self.assertTrue(fp.exists() and fp.stat().st_size > 10000, f"Missing Three.js vendor file: {fp}")
        gltf_txt = (vdir / "GLTFLoader.js").read_text(encoding="utf-8")
        self.assertNotIn("from 'three'", gltf_txt)

        # 4. SW precache, Netlify headers, and strict CSP checks for all new v6.0 modules
        sw_txt = (ROOT / "app" / "sw.js").read_text(encoding="utf-8")
        for rel in ("./arena3d.js", "./arenaGameplay.js", "./cardDrag.js", "./vendor/three/three.module.min.js", "/assets/models/", "/assets/game/"):
            self.assertIn(rel, sw_txt, f"Missing {rel} in app/sw.js")
        toml_txt = (ROOT / "netlify.toml").read_text(encoding="utf-8")
        for hdr in ('for = "/assets/models/*"', 'for = "/assets/game/*"', 'for = "/vendor/*"'):
            self.assertIn(hdr, toml_txt, f"Missing {hdr} in netlify.toml")
        for fname in ("arena3d.js", "arenaGameplay.js", "cardDrag.js"):
            src = (ROOT / "app" / fname).read_text(encoding="utf-8")
            self.assertNotIn("onclick=", src.lower(), f"CSP violation in {fname}")
            self.assertNotIn("onerror=", src.lower(), f"CSP violation in {fname}")

    def test_v70_hdr_bloom_blender_vault_and_bespoke_aaa_art(self):
        # 1. All 5 Blender 5.2 GLB models (incl. Jumbotron & Tearable 3D Mystery Pack) exist with valid glTF magic
        models_dir = ROOT / "app" / "assets" / "models"
        for mname in ("pro_basketball.glb", "nba_hoop.glb", "larry_trophy.glb", "arena_jumbotron.glb", "mystery_pack_3d.glb"):
            fp = models_dir / mname
            self.assertTrue(fp.exists() and fp.stat().st_size > 15000, f"Missing/corrupt Blender GLB: {fp}")
            self.assertEqual(fp.read_bytes()[:4], b"glTF", f"Invalid GLB binary header in {mname}")

        # 2. All 8 new v7.0 bespoke AAA environment, sculpted card frame & additive VFX sprites exist
        game_dir = ROOT / "app" / "assets" / "game"
        for gname in (
            "arena_stadium_bg.webp", "pack_vault_bg.webp", "vfx_energy_burst.webp", "vfx_fire_ring.webp",
            "frame_darkmatter.webp", "frame_opal.webp", "frame_gold.webp", "frame_sapphire.webp",
        ):
            fp = game_dir / gname
            self.assertTrue(fp.exists() and fp.stat().st_size > 8000, f"Missing/tiny v7.0 artwork: {fp}")

        # 3. All 10 self-hosted Three.js HDR Bloom post-processing modules exist with zero bare `'three'` imports
        post_dir = ROOT / "app" / "vendor" / "three" / "post"
        post_files = (
            "EffectComposer.js", "RenderPass.js", "Pass.js", "ShaderPass.js", "MaskPass.js",
            "UnrealBloomPass.js", "OutputPass.js", "CopyShader.js", "LuminosityHighPassShader.js", "OutputShader.js",
        )
        sw_txt = (ROOT / "app" / "sw.js").read_text(encoding="utf-8")
        self.assertIn("./packVault3d.js", sw_txt)
        for pf in post_files:
            fp = post_dir / pf
            self.assertTrue(fp.exists() and fp.stat().st_size > 500, f"Missing Three.js post module: {fp}")
            txt = fp.read_text(encoding="utf-8")
            self.assertNotIn("from 'three'", txt, f"Unrewritten bare 'three' import in {pf}")
            self.assertIn(f"./vendor/three/post/{pf}", sw_txt, f"Missing {pf} in app/sw.js precache")

        # 4. Strict CSP compliance on packVault3d.js & arena3d.js
        for fname in ("packVault3d.js", "arena3d.js"):
            src = (ROOT / "app" / fname).read_text(encoding="utf-8")
            self.assertNotIn("onclick=", src.lower(), f"CSP violation in {fname}")
            self.assertNotIn("onerror=", src.lower(), f"CSP violation in {fname}")

    def test_v80_white_nba_editorial_tunnel_and_fullscreen_3d_pack(self):
        # 1. Real NBA Arena Player Tunnel & all 4 White-Pearl NBA collector card frames exist on disk
        game_dir = ROOT / "app" / "assets" / "game"
        for gname in (
            "nba_tunnel_bg.webp", "frame_white_goat.webp", "frame_white_opal.webp",
            "frame_white_gold.webp", "frame_white_sapphire.webp",
        ):
            fp = game_dir / gname
            self.assertTrue(fp.exists() and fp.stat().st_size > 8000, f"Missing/tiny v8.0 artwork: {fp}")

        # 2. Zero cone spotlight meshes in arena3d.js + multi-phase choreography engine present
        a3d_src = (ROOT / "app" / "arena3d.js").read_text(encoding="utf-8")
        self.assertNotIn("ConeGeometry", a3d_src, "Spotlight cone meshes should be removed from arena3d.js")
        self.assertIn("dunk_flight", a3d_src)
        self.assertIn("rebuildShotArcRibbon", a3d_src)
        self.assertIn("netSwishL", a3d_src)

        # 3. Full-Screen Naked-Eye 3D Multi-Pack Carousel -> Team Pack Reveal -> Swipe-to-Rip -> 3D Player Cards Erupt Into Draft Pool + Clean Light Theme
        pv_src = (ROOT / "app" / "packVault3d.js").read_text(encoding="utf-8")
        self.assertIn("export function launchFullscreenPack3D", pv_src)
        self.assertIn("selectMysteryPack", pv_src)
        self.assertIn("ripTeamPackAndEruptCards", pv_src)
        self.assertIn("raycastMysteryPack", pv_src)
        self.assertIn("screenToWorldAtZ", pv_src)
        self.assertIn("buildPlayer3DCardTexture", pv_src)
        ga_src = (ROOT / "app" / "gameAudio.js").read_text(encoding="utf-8")
        for sfx_key in ("case 'cardRiffle'", "case 'cardFan'", "case 'cardPull'", "case 'cardFlip'"):
            self.assertIn(sfx_key, ga_src, f"Missing poker card SFX {sfx_key} in gameAudio.js")
        app_src = (ROOT / "app" / "app.js").read_text(encoding="utf-8")
        self.assertNotIn("classList.toggle('is-arena-dark'", app_src)

    def test_v100_standalone_game_app_and_native_apk_exe_pipeline(self):
        import re
        import subprocess
        # 1. Standalone game entry files, manifest, icons, CSP compliance & SW precache
        game_html = (ROOT / "app" / "game.html").read_text(encoding="utf-8")
        self.assertIn('src="native_env.js"', game_html)
        self.assertIn('src="gameApp.js"', game_html)
        self.assertIn('href="game.webmanifest"', game_html)
        self.assertNotIn("onclick=", game_html.lower())
        self.assertNotIn("onerror=", game_html.lower())
        self.assertEqual(re.findall(r"<script(?![^>]*\bsrc=)[^>]*>", game_html, re.I), [], "Inline <script> forbidden by CSP")

        game_js = (ROOT / "app" / "gameApp.js").read_text(encoding="utf-8")
        self.assertNotIn("onclick=", game_js.lower())
        self.assertNotIn("onerror=", game_js.lower())
        self.assertIn("renderDraftArena", game_js)
        self.assertIn("renderSimulationLabView", game_js)

        gm_manifest = json.loads((ROOT / "app" / "game.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual(gm_manifest.get("start_url"), "./game.html")
        for ico in ("app_icon_192.png", "app_icon_512.png"):
            fp = ROOT / "app" / "assets" / "game" / ico
            self.assertTrue(fp.exists() and fp.stat().st_size > 2000, f"Missing PWA game icon: {fp}")

        sw_txt = (ROOT / "app" / "sw.js").read_text(encoding="utf-8")
        for rel in ("./game.html", "./gameApp.js", "./game.webmanifest", "./native_env.js"):
            self.assertIn(rel, sw_txt, f"Missing {rel} in app/sw.js")

        # 2. Cross-origin Online 2P Room CORS headers + native API origin support
        room_fn = (ROOT / "netlify" / "functions" / "room.mjs").read_text(encoding="utf-8")
        self.assertIn("access-control-allow-origin", room_fn)
        self.assertIn("req.method === 'OPTIONS'", room_fn)
        draft_js = (ROOT / "app" / "views_draft.js").read_text(encoding="utf-8")
        self.assertIn("__NBA_API_BASE__", draft_js)

        # 3. Capacitor 6 Android + Tauri v2 Windows native project configs & icons
        cap_cfg = json.loads((ROOT / "native" / "android-cap" / "capacitor.config.json").read_text(encoding="utf-8"))
        self.assertEqual(cap_cfg["appId"], "com.nbapsi.draftarena")
        self.assertEqual(cap_cfg["webDir"], "../../dist_game")
        self.assertEqual(cap_cfg["server"]["androidScheme"], "https")
        for bucket in ("mipmap-mdpi", "mipmap-hdpi", "mipmap-xhdpi", "mipmap-xxhdpi", "mipmap-xxxhdpi"):
            bdir = ROOT / "native" / "android-cap" / "icons" / bucket
            self.assertTrue((bdir / "ic_launcher.png").exists(), f"Missing Android icon in {bucket}")
            self.assertTrue((bdir / "ic_launcher_foreground.png").exists(), f"Missing adaptive foreground in {bucket}")

        tauri_cfg = json.loads((ROOT / "native" / "desktop-tauri" / "src-tauri" / "tauri.conf.json").read_text(encoding="utf-8"))
        self.assertEqual(tauri_cfg["identifier"], "com.nbapsi.draftarena")
        self.assertEqual(tauri_cfg["build"]["frontendDist"], "../../../dist_game")
        self.assertIn("nsis", tauri_cfg["bundle"]["targets"])
        for ticon in ("32x32.png", "128x128.png", "128x128@2x.png", "icon.ico"):
            fp = ROOT / "native" / "desktop-tauri" / "src-tauri" / "icons" / ticon
            self.assertTrue(fp.exists() and fp.stat().st_size > 1000, f"Missing Tauri icon: {fp}")

        # 4. Offline dist_game bundle builder succeeds cleanly & verifies full ES module graph
        res = subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "prepare_game_bundle.py")],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(res.returncode, 0, f"prepare_game_bundle.py failed:\n{res.stdout}\n{res.stderr}")
        self.assertIn("ES modules verified", res.stdout)
        self.assertTrue((ROOT / "dist_game" / "index.html").exists())
        nat_env = (ROOT / "dist_game" / "native_env.js").read_text(encoding="utf-8")
        self.assertIn("window.__NBA_NATIVE_APP__ = true;", nat_env)
        self.assertIn("https://nba-psi-calculator.pages.dev", nat_env)

        # 5. Automated GitHub Actions APK + Windows EXE Release workflow verified (quota-safe manual/tag trigger)
        wf_txt = (ROOT / ".github" / "workflows" / "release-game-apps.yml").read_text(encoding="utf-8")
        for token in ("workflow_dispatch", "game-v*", "build-android-apk", "build-windows-exe", "publish-release", "apksigner", "npx tauri build", "softprops/action-gh-release"):
            self.assertIn(token, wf_txt, f"Missing {token} in release-game-apps.yml")

        # 6. Cloudflare Pages Functions (/api/room) + app/_headers parity verified
        cf_room = (ROOT / "functions" / "api" / "room.js").read_text(encoding="utf-8")
        for tok in ("export async function onRequest", "access-control-allow-origin", "NBA_ROOMS", "safeTokenEq", "rematch"):
            self.assertIn(tok, cf_room, f"Missing {tok} in functions/api/room.js")
        cf_hdr = (ROOT / "app" / "_headers").read_text(encoding="utf-8")
        for tok in ("/data/chunks/*", "/assets/models/*", "/game.html", "Content-Security-Policy"):
            self.assertIn(tok, cf_hdr, f"Missing {tok} in app/_headers")

    def test_v102_realtime_multiplayer_atomic_pick_swap_team_prime_and_do_worker(self):
        import launch_calculator as lc

        # 1. Full 8-man simultaneous 2P game with team_prime:* versions, interleaved spins, swaps & zero lost picks!
        st, cr = lc.handle_local_room_api("POST", "", {"action": "create", "mode": "franchise", "rosterSize": 8, "turnMode": "simultaneous", "name": "HostA"})
        self.assertEqual(st, 200)
        code, tok_a = cr["code"], cr["token"]
        st, jn = lc.handle_local_room_api("POST", "", {"action": "join", "code": code, "name": "GuestB"})
        self.assertEqual(st, 200)
        tok_b = jn["token"]

        picks_a = [
            ("johnsma02", "team_prime:LAL", "LAL"),
            ("jordami01", "team_prime:CHI", "CHI"),
            ("birdla01", "team_prime:BOS", "BOS"),
            ("duncati01", "team_prime:SAS", "SAS"),
            ("onealsh01", "team_prime:LAL", "LAL"),
            ("ginobma01", "team_prime:SAS", "SAS"),
            ("pippesc01", "team_prime:CHI", "CHI"),
            ("garneke01", "team_prime:MIN", "MIN"),
        ]
        picks_b = [
            ("curryst01", "team_prime:GSW", "GSW"),
            ("bryanko01", "team_prime:LAL", "LAL"),
            ("jamesle01", "team_prime:MIA", "MIA"),
            ("nowitdi01", "team_prime:DAL", "DAL"),
            ("olajuha01", "team_prime:HOU", "HOU"),
            ("wadedw01", "team_prime:MIA", "MIA"),
            ("duranke01", "team_prime:OKC", "OKC"),
            ("jokicni01", "team_prime:DEN", "DEN"),
        ]

        # Interleave fire-and-forget spins + atomic picks on both sides; also verify duplicate opponent pick rejected
        for i in range(8):
            st_sa, _ = lc.handle_local_room_api("POST", "", {"action": "spin", "code": code, "token": tok_a, "spin": {"tm": picks_a[i][2], "year": None, "spinning": False}})
            self.assertEqual(st_sa, 200)
            st_pa, res_a = lc.handle_local_room_api("POST", "", {"action": "pick", "code": code, "token": tok_a, "slotIdx": i, "pick": {"id": picks_a[i][0], "ver": picks_a[i][1], "tm": picks_a[i][2]}})
            self.assertEqual(st_pa, 200, f"Pick A #{i} failed: {res_a}")
            # Confirm team_prime:* version preserved verbatim (previously stripped to 'prime' causing 409 lockouts!)
            self.assertEqual(res_a["room"]["sideA"]["roster"][i]["ver"], picks_a[i][1])

            if i == 0:
                # Duplicate opponent pick must be rejected cleanly with 409
                st_dup, dup_res = lc.handle_local_room_api("POST", "", {"action": "pick", "code": code, "token": tok_b, "slotIdx": 0, "pick": {"id": picks_a[0][0], "ver": picks_a[0][1], "tm": picks_a[0][2]}})
                self.assertEqual(st_dup, 409)
                self.assertIn("opponent", dup_res["error"].lower())

            st_sb, _ = lc.handle_local_room_api("POST", "", {"action": "spin", "code": code, "token": tok_b, "spin": {"tm": picks_b[i][2], "year": None, "spinning": False}})
            self.assertEqual(st_sb, 200)
            st_pb, res_b = lc.handle_local_room_api("POST", "", {"action": "pick", "code": code, "token": tok_b, "slotIdx": i, "pick": {"id": picks_b[i][0], "ver": picks_b[i][1], "tm": picks_b[i][2]}})
            self.assertEqual(st_pb, 200, f"Pick B #{i} failed: {res_b}")
            self.assertEqual(res_b["room"]["sideB"]["roster"][i]["ver"], picks_b[i][1])

        # Verify full 8v8 completion + atomic swap + rematch
        st_g, fin = lc.handle_local_room_api("GET", f"code={code}")
        self.assertEqual(st_g, 200)
        self.assertEqual(fin["room"]["turn"], "done")
        self.assertEqual(len([x for x in fin["room"]["sideA"]["roster"] if x]), 8)
        self.assertEqual(len([x for x in fin["room"]["sideB"]["roster"] if x]), 8)

        st_sw, sw = lc.handle_local_room_api("POST", "", {"action": "swap", "code": code, "token": tok_a, "idxA": 0, "idxB": 5})
        self.assertEqual(st_sw, 200)
        self.assertEqual(sw["room"]["sideA"]["roster"][0]["id"], "ginobma01")
        self.assertEqual(sw["room"]["sideA"]["roster"][5]["id"], "johnsma02")

        st_rm, rm = lc.handle_local_room_api("POST", "", {"action": "rematch", "code": code, "token": tok_a})
        self.assertEqual(st_rm, 200)
        self.assertEqual(rm["room"]["rematchCount"], 1)

        # 2. Verify Cloudflare Durable Object WebSocket Worker + Service Binding proxy + WebSocket CSP + Client WS
        do_src = (ROOT / "workers" / "room-realtime" / "src" / "index.js").read_text(encoding="utf-8")
        for tok in ("export class DraftRoomDO extends DurableObject", "acceptWebSocket", "webSocketMessage", "broadcastRoom", "team_prime:", "action === 'pick'", "action === 'spin'", "action === 'swap'"):
            self.assertIn(tok, do_src, f"Missing {tok} in workers/room-realtime/src/index.js")
        wrangler_cfg = json.loads((ROOT / "workers" / "room-realtime" / "wrangler.jsonc").read_text(encoding="utf-8"))
        self.assertEqual(wrangler_cfg["durable_objects"]["bindings"][0]["class_name"], "DraftRoomDO")
        self.assertIn("DraftRoomDO", wrangler_cfg["migrations"][0]["new_sqlite_classes"])

        cf_room = (ROOT / "functions" / "api" / "room.js").read_text(encoding="utf-8")
        self.assertIn("env?.ROOM_REALTIME", cf_room)
        self.assertIn("team_prime:", cf_room)
        cf_hdr = (ROOT / "app" / "_headers").read_text(encoding="utf-8")
        self.assertIn("wss://*.pages.dev", cf_hdr)

        draft_src = (ROOT / "app" / "views_draft.js").read_text(encoding="utf-8")
        for tok in ("ensureOnlineRoomSocket", "pushSpinStatusToRoom", "pushAtomicPickToRoom", "pushAtomicSwapToRoom", "draft-room-ping-pill"):
            self.assertIn(tok, draft_src, f"Missing {tok} in app/views_draft.js")


if __name__ == "__main__":
    unittest.main()
