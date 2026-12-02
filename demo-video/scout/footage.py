#!/usr/bin/env python3
"""Scout: find freely licensed construction videos on Wikimedia Commons and build contact sheets.

Runs on GitHub Actions (the build sandbox cannot reach Wikimedia). Output in $OUT:
  candidates.json  every usable candidate with license, author, size and URLs
  sheet-NN.png     contact sheets, 6 candidates per sheet, 4 frames each
"""

import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

UA = "PhantomInspectDemoVideo/1.0 (https://github.com/nduy1234/kara; demo video build on GitHub Actions)"
API = "https://commons.wikimedia.org/w/api.php"
OUT = Path(os.environ.get("OUT", "scout-footage"))
OUT.mkdir(parents=True, exist_ok=True)

QUERIES = [
    "construction site interior",
    "building under construction interior",
    "drywall",
    "drywall installation",
    "renovation interior",
    "construction walkthrough",
    "house construction",
    "construction inspection",
    "apartment construction",
    "unfinished building interior",
    "construction work indoors",
    "plastering wall",
    "crack in wall",
    "electrical wiring installation",
    "timber framing house",
    "USACE construction",
    "construction progress",
    "building renovation",
    "interior finishing works",
    "water damage ceiling",
]
LICENSE_OK = re.compile(r"^(cc0|cc[- ]zero|public domain|pd\b|pd-|cc[- ]by(-sa)?[- ]?\d)", re.I)


def api(params):
    params = {**params, "format": "json", "formatversion": "2"}
    req = urllib.request.Request(API + "?" + urllib.parse.urlencode(params), headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def strip_html(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", s or "")).strip()


found = {}
for rank_q, q in enumerate(QUERIES):
    try:
        data = api(
            {
                "action": "query",
                "generator": "search",
                "gsrnamespace": 6,
                "gsrlimit": 40,
                "gsrsearch": f"{q} filetype:video",
                "prop": "videoinfo",
                "viprop": "url|size|mime|extmetadata|derivatives",
                "viextmetadatafilter": "LicenseShortName|Artist|ImageDescription|DateTimeOriginal|LicenseUrl|AttributionRequired",
            }
        )
    except Exception as e:  # keep scouting if one query fails
        print(f"query failed: {q}: {e}", file=sys.stderr)
        continue
    for page in data.get("query", {}).get("pages", []):
        info = (page.get("videoinfo") or [None])[0]
        if not info:
            continue
        meta = info.get("extmetadata", {})
        lic = strip_html(meta.get("LicenseShortName", {}).get("value", ""))
        dur = float(info.get("duration") or 0)
        w, h = int(info.get("width") or 0), int(info.get("height") or 0)
        if not LICENSE_OK.search(lic) or not (8 <= dur <= 900) or w < 1280 or h < 700 or w < h:
            continue
        title = page["title"]
        derivs = [d for d in info.get("derivatives", []) if "webm" in d.get("type", "")]
        small = sorted(derivs, key=lambda d: abs(int(d.get("height") or 0) - 360))
        c = found.setdefault(
            title,
            {
                "title": title,
                "page": info.get("descriptionurl"),
                "url": info.get("url"),
                "mime": info.get("mime"),
                "width": w,
                "height": h,
                "duration": round(dur, 1),
                "bytes": info.get("size"),
                "license": lic,
                "license_url": meta.get("LicenseUrl", {}).get("value", ""),
                "artist": strip_html(meta.get("Artist", {}).get("value", ""))[:200],
                "description": strip_html(meta.get("ImageDescription", {}).get("value", ""))[:300],
                "date": strip_html(meta.get("DateTimeOriginal", {}).get("value", ""))[:40],
                "preview": (small[0]["src"] if small else info.get("url")),
                "derivatives": [
                    {"src": d["src"], "type": d.get("type"), "height": d.get("height"), "key": d.get("transcodekey")}
                    for d in derivs
                ],
                "queries": [],
                "best_rank": 10**6,
            },
        )
        c["queries"].append(q)
        c["best_rank"] = min(c["best_rank"], rank_q * 100 + int(page.get("index", 99)))

cands = sorted(found.values(), key=lambda c: (-len(c["queries"]), c["best_rank"]))[:48]
(OUT / "candidates.json").write_text(json.dumps(cands, indent=2))
print(f"{len(found)} usable files, keeping {len(cands)}")

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"


def esc(s):
    return s.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\u2019").replace("%", "\\%")


rows = []
for i, c in enumerate(cands):
    tiles = []
    for k, frac in enumerate((0.12, 0.37, 0.62, 0.87)):
        png = OUT / f"t{i:02d}-{k}.png"
        t = max(0.5, c["duration"] * frac)
        r = subprocess.run(
            [
                "ffmpeg", "-v", "error", "-y", "-user_agent", UA, "-ss", f"{t:.2f}", "-i", c["preview"],
                "-frames:v", "1", "-vf", "scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2",
                str(png),
            ],
            capture_output=True,
            timeout=120,
        )
        if r.returncode == 0 and png.exists():
            tiles.append(png)
    if len(tiles) < 2:
        print(f"skip {c['title']}: no frames", file=sys.stderr)
        continue
    label = f"#{i:02d}  {c['duration']:.0f}s  {c['width']}x{c['height']}  {c['license']}  {c['title'][5:70]}"
    row = OUT / f"row{i:02d}.png"
    inputs = sum([["-i", str(p)] for p in tiles], [])
    n = len(tiles)
    filt = (
        "".join(f"[{j}:v]" for j in range(n))
        + f"hstack=inputs={n},pad=1280:212:0:32:color=0x111827,"
        + f"drawtext=fontfile={FONT}:text='{esc(label)}':x=8:y=8:fontsize=17:fontcolor=white"
    )
    subprocess.run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", filt, str(row)], check=False)
    if row.exists():
        rows.append(row)
    for p in tiles:
        p.unlink()

for s in range(0, len(rows), 6):
    chunk = rows[s : s + 6]
    inputs = sum([["-i", str(p)] for p in chunk], [])
    filt = "".join(f"[{j}:v]" for j in range(len(chunk))) + f"vstack=inputs={len(chunk)}"
    if len(chunk) == 1:
        filt = "[0:v]null"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", filt, str(OUT / f"sheet-{s // 6:02d}.png")],
        check=False,
    )
for p in rows:
    p.unlink()
print("sheets:", sorted(p.name for p in OUT.glob("sheet-*.png")))
