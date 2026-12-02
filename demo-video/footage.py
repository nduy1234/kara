#!/usr/bin/env python3
"""Fetch the real construction footage used in the video and prepare it.

Both clips come from Wikimedia Commons under CC BY 3.0. The license is re-checked through the
Commons API on every build, and the build stops if it has changed. Output in $OUT:
  site-walkthrough.webm  42 s, 1280x720, no audio: the clip uploaded to PhantomInspect on camera
  intro.webm             17 s, 1920x1080, no audio: background of the opening titles
  credits.json           title, author, license and source page of each clip
"""

import json
import os
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

UA = "PhantomInspectDemoVideo/1.0 (https://github.com/nduy1234/kara; demo video build on GitHub Actions)"
API = "https://commons.wikimedia.org/w/api.php"
OUT = Path(os.environ.get("OUT", Path(__file__).resolve().parent / "out" / "footage"))
CACHE = Path(os.environ.get("FOOTAGE_CACHE", OUT / "cache"))
OUT.mkdir(parents=True, exist_ok=True)
CACHE.mkdir(parents=True, exist_ok=True)

CLIPS = [
    {
        "name": "site-walkthrough.webm",
        "title": "File:Architecture - Chantier - PCA - 52 Champs Elysées.webm",
        "use": "original",
        "start": 12.0,
        "duration": 42.0,
        "vf": "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=30",
        "crf": "33",
    },
    {
        "name": "intro.webm",
        "title": "File:Chantier -ID Ciné-10 Novembre 2020-Colomiers.webm",
        "use": "1080p.vp9.webm",
        "start": 4.0,
        "duration": 17.0,
        "vf": "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30",
        "crf": "31",
    },
]
EXPECTED_LICENSE = "CC BY 3.0"


def get(url, timeout=300):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def info(title):
    q = {
        "action": "query",
        "format": "json",
        "formatversion": "2",
        "titles": title,
        "prop": "videoinfo",
        "viprop": "url|size|mime|extmetadata|derivatives",
        "viextmetadatafilter": "LicenseShortName|LicenseUrl|Artist",
    }
    page = json.loads(get(API + "?" + urllib.parse.urlencode(q), 60))["query"]["pages"][0]
    if "missing" in page:
        sys.exit(f"Commons file not found: {title}")
    return page, page["videoinfo"][0]


def strip(s):
    import re

    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", s or "")).strip()


credits = []
for clip in CLIPS:
    page, vi = info(clip["title"])
    meta = vi.get("extmetadata", {})
    lic = strip(meta.get("LicenseShortName", {}).get("value"))
    if lic != EXPECTED_LICENSE:
        sys.exit(f'License of {clip["title"]} is now "{lic}", expected {EXPECTED_LICENSE}. Review it before building.')
    if clip["use"] == "original":
        src_url = vi["url"]
    else:
        match = [d for d in vi.get("derivatives", []) if d.get("transcodekey") == clip["use"]]
        if not match:
            sys.exit(f'No {clip["use"]} derivative for {clip["title"]}')
        src_url = match[0]["src"]
    cached = CACHE / (urllib.parse.quote(clip["title"], safe="")[:120] + "." + clip["use"].replace("/", "_"))
    if not cached.exists() or cached.stat().st_size == 0:
        print(f"download {src_url[:110]}")
        cached.write_bytes(get(src_url))
    out = OUT / clip["name"]
    subprocess.run(
        [
            "ffmpeg", "-v", "error", "-y", "-ss", str(clip["start"]), "-t", str(clip["duration"]),
            "-i", str(cached), "-an", "-vf", clip["vf"], "-pix_fmt", "yuv420p",
            "-c:v", "libvpx-vp9", "-crf", clip["crf"], "-b:v", "0", "-row-mt", "1",
            "-deadline", "good", "-cpu-used", "4", str(out),
        ],
        check=True,
    )
    probe = json.loads(
        subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_name,width,height",
             "-of", "json", str(out)],
            capture_output=True, text=True, check=True,
        ).stdout
    )
    credits.append(
        {
            "file": clip["name"],
            "title": clip["title"].removeprefix("File:").rsplit(".", 1)[0],
            "author": strip(meta.get("Artist", {}).get("value")),
            "license": lic,
            "license_url": meta.get("LicenseUrl", {}).get("value", ""),
            "source": vi.get("descriptionurl"),
            "used": f'{clip["duration"]:.0f} s from {clip["start"]:.0f} s, trimmed, re-encoded, no audio',
            "probe": probe,
        }
    )
    print(f'{clip["name"]}: {out.stat().st_size / 1e6:.1f} MB, {probe["format"]["duration"]} s')

(OUT / "credits.json").write_text(json.dumps(credits, indent=1, ensure_ascii=False))
line = "Construction footage: " + "; ".join(
    f'\u201c{c["title"]}\u201d by {c["author"]} ({c["license"]}, Wikimedia Commons)' for c in credits
)
(OUT / "credits.txt").write_text(line + ". Clips trimmed and re-encoded.\n")
print(line)
