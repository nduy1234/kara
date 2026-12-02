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
import time
import urllib.parse
import urllib.request
from pathlib import Path

UA = "PhantomInspectDemoVideo/1.0 (https://github.com/nduy1234/kara; demo video build on GitHub Actions)"
API = "https://commons.wikimedia.org/w/api.php"
OUT = Path(os.environ.get("OUT", "scout-footage"))
OUT.mkdir(parents=True, exist_ok=True)
TMP = OUT / "tmp"
TMP.mkdir(exist_ok=True)

QUERIES = [
    "home inspection",
    "house inspection",
    "building inspection",
    "FEMA inspector",
    "flood damaged home interior",
    "water damage house",
    "damaged ceiling",
    "mold remediation",
    "drywall repair",
    "drywall installation",
    "construction site tour",
    "construction site walk",
    "unfinished interior",
    "house under construction interior",
    "building interior under construction",
    "new construction house",
    "apartment renovation",
    "renovation work interior",
    "Habitat for Humanity house build",
    "electrician wiring house",
    "plumbing installation",
    "concrete floor pour",
    "construction progress",
    "barracks construction",
    "school construction",
    "hospital construction",
    "framing house construction",
    "construction worker interior",
]
if os.environ.get("QUERIES"):
    QUERIES = [q for q in os.environ["QUERIES"].split("|") if q.strip()]
TITLES = [t for t in os.environ.get("TITLES", "").split("|") if t.strip()]
NFRAMES = int(os.environ.get("NFRAMES", "4"))
LICENSE_OK = re.compile(r"^(cc0|cc[- ]zero|public domain|pd\b|pd-|cc[- ]by[- ]?\d)", re.I)  # no ShareAlike
LICENSE_SA = re.compile(r"^cc[- ]by-sa", re.I)
BAD = re.compile(
    r"police|shoot|bodycam|deputy|suspect|sheriff|arrest|cuffs|war\b|shelling|missile|bomb|senat|protest|"
    r"epstein|weaving|basket|funeral|church service|interview|speech|lecture|music video",
    re.I,
)


def get(url, timeout=60, retries=4):
    for k in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 503) and k < retries - 1:
                time.sleep(5 * (k + 1))
                continue
            raise


def api(params):
    params = {**params, "format": "json", "formatversion": "2"}
    return json.loads(get(API + "?" + urllib.parse.urlencode(params)))


def strip_html(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", s or "")).strip()


found = {}
for rank_q, q in enumerate(([("titles", "|".join(TITLES))] if TITLES else []) + QUERIES):
    try:
        base = {"titles": q[1]} if isinstance(q, tuple) else {
            "generator": "search",
            "gsrnamespace": 6,
            "gsrlimit": 30,
            "gsrsearch": f"{q} filetype:video",
        }
        q = q[0] if isinstance(q, tuple) else q
        data = api(
            {
                "action": "query",
                **base,
                "prop": "videoinfo",
                "viprop": "url|size|mime|extmetadata|derivatives",
                "viextmetadatafilter": "LicenseShortName|Artist|ImageDescription|DateTimeOriginal|LicenseUrl|Credit",
            }
        )
    except Exception as e:  # keep scouting if one query fails
        print(f"query failed: {q}: {e}", file=sys.stderr)
        continue
    time.sleep(0.5)
    for page in data.get("query", {}).get("pages", []):
        info = (page.get("videoinfo") or [None])[0]
        if not info:
            continue
        meta = info.get("extmetadata", {})
        lic = strip_html(meta.get("LicenseShortName", {}).get("value", ""))
        desc = strip_html(meta.get("ImageDescription", {}).get("value", ""))
        dur = float(info.get("duration") or 0)
        w, h = int(info.get("width") or 0), int(info.get("height") or 0)
        title = page["title"]
        sa = bool(LICENSE_SA.search(lic))
        if not (LICENSE_OK.search(lic) or sa) or BAD.search(title + " " + desc[:200]):
            continue
        if not (8 <= dur <= 1200) or w < 1280 or h < 700 or w < h:
            continue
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
                "share_alike": sa,
                "license_url": meta.get("LicenseUrl", {}).get("value", ""),
                "artist": strip_html(meta.get("Artist", {}).get("value", ""))[:200],
                "credit": strip_html(meta.get("Credit", {}).get("value", ""))[:200],
                "description": desc[:400],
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
        c["best_rank"] = min(c["best_rank"], -1 if q == "titles" else int(page.get("index", 99)))

# Prefer attribution-only licenses, then relevance.
cands = sorted(found.values(), key=lambda c: (c["share_alike"], c["best_rank"], -len(c["queries"])))[:42]
(OUT / "candidates.json").write_text(json.dumps(cands, indent=2))
print(f"{len(found)} usable files, keeping {len(cands)}")

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"


def esc(s):
    return s.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\u2019").replace("%", "\\%")


rows = []
for i, c in enumerate(cands):
    src = TMP / f"c{i:02d}.webm"
    try:
        src.write_bytes(get(c["preview"], timeout=180))
    except Exception as e:
        print(f"download failed #{i} {c['title']}: {e}", file=sys.stderr)
        continue
    time.sleep(1)
    tiles = []
    for k, frac in enumerate([(j + 0.5) / NFRAMES for j in range(NFRAMES)]):
        png = TMP / f"t{i:02d}-{k}.png"
        t = max(0.3, c["duration"] * frac)
        r = subprocess.run(
            [
                "ffmpeg", "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", str(src), "-frames:v", "1",
                "-vf", "scale=320:180:force_original_aspect_ratio=decrease,pad=320:180:(ow-iw)/2:(oh-ih)/2",
                str(png),
            ],
            capture_output=True,
            text=True,
            timeout=120,
        )
        if r.returncode == 0 and png.exists():
            tiles.append(png)
        elif k == 0:
            print(f"frame failed #{i}: {r.stderr.strip()[:300]}", file=sys.stderr)
    src.unlink(missing_ok=True)
    if not tiles:
        continue
    sa = " SA" if c["share_alike"] else ""
    label = f"#{i:02d}  {c['duration']:.0f}s  {c['width']}x{c['height']}  {c['license']}{sa}  {c['title'][5:75]}"
    row = TMP / f"row{i:02d}.png"
    inputs = sum([["-i", str(p)] for p in tiles], [])
    n = len(tiles)
    groups = [list(range(j, min(j + 4, n))) for j in range(0, n, 4)]
    parts, labels = [], []
    for g_i, g in enumerate(groups):
        ins = "".join(f"[{j}:v]" for j in g)
        parts.append(f"{ins}hstack=inputs={len(g)},pad=1280:180:0:0:color=0x111827[r{g_i}]" if len(g) > 1 else f"{ins}pad=1280:180:0:0:color=0x111827[r{g_i}]")
        labels.append(f"[r{g_i}]")
    stack = f"{''.join(labels)}vstack=inputs={len(labels)}" if len(labels) > 1 else f"{labels[0]}null"
    height = 32 + 180 * len(groups)
    filt = (
        ";".join(parts)
        + f";{stack},pad=1280:{height}:0:32:color=0x111827,"
        + f"drawtext=fontfile={FONT}:text='{esc(label)}':x=8:y=8:fontsize=17:fontcolor=white"
    )
    subprocess.run(["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", filt, str(row)], check=False)
    if row.exists():
        rows.append(row)

for s in range(0, len(rows), 6):
    chunk = rows[s : s + 6]
    inputs = sum([["-i", str(p)] for p in chunk], [])
    filt = "".join(f"[{j}:v]" for j in range(len(chunk))) + f"vstack=inputs={len(chunk)}" if len(chunk) > 1 else "null"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", *inputs, "-filter_complex", filt, str(OUT / f"sheet-{s // 6:02d}.png")],
        check=False,
    )
subprocess.run(["rm", "-rf", str(TMP)])
print("sheets:", sorted(p.name for p in OUT.glob("sheet-*.png")))
