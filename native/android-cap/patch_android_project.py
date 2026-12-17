#!/usr/bin/env python3
"""Patch freshly generated Capacitor Android project (`native/android-cap/android/`) before Gradle build.

Applies:
  1. Custom NBA Draft Arena launcher icons (legacy, round, and Android 8+ adaptive foreground + #1D428A background)
  2. Hardware-accelerated WebView (`android:hardwareAccelerated="true"`) for smooth 60fps Three.js WebGL2
  3. Clean versionName / versionCode metadata in `app/build.gradle`
"""

from __future__ import annotations

import re
import shutil
import sys
from pathlib import Path

CAP_DIR = Path(__file__).resolve().parent
ANDROID_DIR = CAP_DIR / "android"
APP_MAIN = ANDROID_DIR / "app" / "src" / "main"
RES_DIR = APP_MAIN / "res"
ICONS_SRC = CAP_DIR / "icons"

APP_VERSION_NAME = "10.1.0"
APP_VERSION_CODE = 10100


def install_icons() -> None:
    if not ICONS_SRC.exists():
        raise FileNotFoundError(f"Missing generated Android icons directory: {ICONS_SRC}")

    # Copy all generated mipmap PNGs and remove any default .webp icons that could shadow them
    for bucket_dir in ICONS_SRC.iterdir():
        if not bucket_dir.is_dir() or not bucket_dir.name.startswith("mipmap-"):
            continue
        dst_bucket = RES_DIR / bucket_dir.name
        dst_bucket.mkdir(parents=True, exist_ok=True)
        for stale in dst_bucket.glob("ic_launcher*.webp"):
            stale.unlink()
        for png in bucket_dir.glob("*.png"):
            shutil.copy2(png, dst_bucket / png.name)

    # Ensure adaptive icon XMLs point to our crisp foreground + NBA Royal Blue background
    anydpi = RES_DIR / "mipmap-anydpi-v26"
    anydpi.mkdir(parents=True, exist_ok=True)
    adaptive_xml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n'
        '    <background android:drawable="@color/ic_launcher_background"/>\n'
        '    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n'
        '</adaptive-icon>\n'
    )
    (anydpi / "ic_launcher.xml").write_text(adaptive_xml, encoding="utf-8")
    (anydpi / "ic_launcher_round.xml").write_text(adaptive_xml, encoding="utf-8")

    # Add or update ic_launcher_background color in res/values/ic_launcher_background.xml
    values_dir = RES_DIR / "values"
    values_dir.mkdir(parents=True, exist_ok=True)
    bg_xml = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        '<resources>\n'
        '    <color name="ic_launcher_background">#1D428A</color>\n'
        '</resources>\n'
    )
    (values_dir / "ic_launcher_background.xml").write_text(bg_xml, encoding="utf-8")

    # Update colors.xml if present so splash/status colors match NBA Royal Blue
    colors_path = values_dir / "colors.xml"
    if colors_path.exists():
        c_txt = colors_path.read_text(encoding="utf-8")
        c_txt = re.sub(r'(<color name="colorPrimary">)[^<]+(</color>)', r'\g<1>#1D428A\g<2>', c_txt)
        c_txt = re.sub(r'(<color name="colorPrimaryDark">)[^<]+(</color>)', r'\g<1>#122B5C\g<2>', c_txt)
        c_txt = re.sub(r'(<color name="colorAccent">)[^<]+(</color>)', r'\g<1>#C8102E\g<2>', c_txt)
        colors_path.write_text(c_txt, encoding="utf-8")


def patch_manifest() -> None:
    manifest_path = APP_MAIN / "AndroidManifest.xml"
    if not manifest_path.exists():
        raise FileNotFoundError(f"Missing {manifest_path}")
    txt = manifest_path.read_text(encoding="utf-8")

    if 'android:hardwareAccelerated="true"' not in txt:
        txt = txt.replace("<application", '<application\n        android:hardwareAccelerated="true"', 1)

    if "android.permission.INTERNET" not in txt:
        txt = txt.replace(
            "</manifest>",
            '    <uses-permission android:name="android.permission.INTERNET" />\n</manifest>',
        )

    manifest_path.write_text(txt, encoding="utf-8")


def patch_build_gradle() -> None:
    gradle_path = ANDROID_DIR / "app" / "build.gradle"
    if not gradle_path.exists():
        raise FileNotFoundError(f"Missing {gradle_path}")
    txt = gradle_path.read_text(encoding="utf-8")
    txt = re.sub(r"versionCode\s+\d+", f"versionCode {APP_VERSION_CODE}", txt, count=1)
    txt = re.sub(r'versionName\s+"[^"]+"', f'versionName "{APP_VERSION_NAME}"', txt, count=1)
    gradle_path.write_text(txt, encoding="utf-8")


def main() -> int:
    if not ANDROID_DIR.exists():
        raise FileNotFoundError("Run `npx cap add android` before patch_android_project.py")
    install_icons()
    patch_manifest()
    patch_build_gradle()
    print("Patched Capacitor Android project (NBA Draft Arena icons, hardwareAccelerated WebGL, v10.0.0).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
