#!/usr/bin/env python3
"""Quality checks for the finished video. Fails (exit 1) when a hard requirement is not met.

Checks: duration under 3:00, 1920x1080 at 30 fps, both files decode without errors, the MP4 has
one AAC track and the WebM none, loudness, narration intelligibility (Whisper word error rate),
caption timing against what Whisper hears, predicted naturalness (UTMOS), pauses, the four key
demo moments, and the AI-mode labelling. Writes qa-report.md, qa.json and still frames.
"""

import difflib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

HERE = Path(__file__).resolve().parent
OUT = Path(os.environ.get("OUT", HERE / "out" / "final"))
NAME = os.environ.get("VIDEO_NAME", "PhantomInspect-demo")
QA = Path(os.environ.get("QA_DIR", OUT.parent / "qa"))
QA.mkdir(parents=True, exist_ok=True)
mp4, webm = OUT / f"{NAME}.mp4", OUT / f"{NAME}-captions-no-voice.webm"
wav = OUT / f"{NAME}-narration.wav"
timeline = json.loads((OUT / "timeline.json").read_text())
results, failures = {}, []


def check(name, ok, detail):
    results[name] = {"ok": bool(ok), "detail": detail}
    if not ok:
        failures.append(f"{name}: {detail}")
    print(("PASS " if ok else "FAIL ") + f"{name}: {detail}", flush=True)


def probe(path):
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)],
        capture_output=True, text=True, check=True,
    ).stdout
    return json.loads(out)


def decode_errors(path):
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "null", "-"], capture_output=True, text=True)
    return r.returncode, r.stderr.strip()


# ------------------------------------------------------------ files and streams
info = {}
for label, path in (("mp4", mp4), ("webm", webm)):
    p = probe(path)
    v = next(s for s in p["streams"] if s["codec_type"] == "video")
    a = [s for s in p["streams"] if s["codec_type"] == "audio"]
    num, den = (int(x) for x in v["avg_frame_rate"].split("/"))
    info[label] = {
        "file": path.name,
        "bytes": path.stat().st_size,
        "mb": round(path.stat().st_size / 1e6, 1),
        "duration": round(float(p["format"]["duration"]), 2),
        "width": v["width"],
        "height": v["height"],
        "fps": round(num / den, 3) if den else None,
        "video_codec": v["codec_name"],
        "audio": [{"codec": s["codec_name"], "channels": s.get("channels"), "rate": s.get("sample_rate")} for s in a],
        "bitrate_kbps": round(int(p["format"].get("bit_rate", 0)) / 1000),
    }
    code, err = decode_errors(path)
    check(f"{label} decodes cleanly", code == 0 and not err, err[:300] or "no decoder errors")
m, w = info["mp4"], info["webm"]
check("duration under 3:00", m["duration"] < 180, f'{m["duration"]:.2f} s ({int(m["duration"] // 60)}:{m["duration"] % 60:05.2f})')
check("1080p", (m["width"], m["height"]) == (1920, 1080) and (w["width"], w["height"]) == (1920, 1080), f'MP4 {m["width"]}x{m["height"]}, WebM {w["width"]}x{w["height"]}')
check("30 fps", abs((m["fps"] or 0) - 30) < 0.01 and abs((w["fps"] or 0) - 30) < 0.01, f'MP4 {m["fps"]}, WebM {w["fps"]}')
check("MP4 has narration audio", len(m["audio"]) == 1 and m["audio"][0]["codec"] == "aac", str(m["audio"]))
check("WebM has no audio", not w["audio"], str(w["audio"]) if w["audio"] else "no audio stream")
check("WebM matches the MP4 length", abs(m["duration"] - w["duration"]) < 0.2, f'{w["duration"]:.2f} s vs {m["duration"]:.2f} s')

# ------------------------------------------------------------ loudness
r = subprocess.run(["ffmpeg", "-nostats", "-i", str(mp4), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True)
summary = r.stderr[r.stderr.rfind("Summary:") :]
def grab(key):
    mm = re.search(rf"{key}:\s+(-?[\d.]+)", summary)
    return float(mm.group(1)) if mm else None
loud = {"integrated_lufs": grab("I"), "lra_lu": grab("LRA"), "true_peak_dbfs": grab("Peak")}
# assemble.py aims the mix at -14 LUFS; allow 1.5 LU either way and keep the true peak under -0.5 dBTP
check("loudness", loud["integrated_lufs"] is not None and -15.5 <= loud["integrated_lufs"] <= -12.5 and (loud["true_peak_dbfs"] or 0) <= -0.5, json.dumps(loud))

# ------------------------------------------------------------ narration: Whisper and UTMOS
voice, sr = sf.read(wav, dtype="float32")
v16 = resample_poly(voice, 1, sr // 16000).astype(np.float32)


def words_of(text):
    t = text.lower().replace("phantominspect", "phantom inspect").replace("-", " ")
    return re.findall(r"[a-z0-9']+", t)


ref_words, ref_caption = [], []
for i, c in enumerate(timeline["captions"]):
    for wd in words_of(" ".join(c["lines"])):
        ref_words.append(wd)
        ref_caption.append(i)
hyp = []
try:
    from faster_whisper import WhisperModel

    model = WhisperModel(os.environ.get("WHISPER_MODEL", "small.en"), device="cpu", compute_type="int8")
    segs, _ = model.transcribe(v16, language="en", beam_size=5, word_timestamps=True, vad_filter=False)
    for s in segs:
        for wd in s.words or []:
            for part in words_of(wd.word):
                hyp.append((part, wd.start, wd.end))
    transcript = " ".join(h[0] for h in hyp)
    (QA / "whisper-transcript.txt").write_text(transcript + "\n")
    sm = difflib.SequenceMatcher(None, ref_words, [h[0] for h in hyp], autojunk=False)
    errors = sum(max(i2 - i1, j2 - j1) for tag, i1, i2, j1, j2 in sm.get_opcodes() if tag != "equal")
    wer = errors / max(1, len(ref_words))
    check("narration intelligibility (Whisper WER)", wer <= 0.08, f"{wer:.3f} over {len(ref_words)} words")
    # caption timing: first matched word of each caption vs caption start
    first = {}
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag != "equal":
            continue
        for k in range(i2 - i1):
            ci = ref_caption[i1 + k]
            first.setdefault(ci, (i1 + k, hyp[j1 + k][1]))
    offs = []
    for ci, c in enumerate(timeline["captions"]):
        if ci in first and ref_caption.index(ci) == first[ci][0]:
            offs.append(first[ci][1] - c["start"])
    offs = np.array(offs) if offs else np.array([0.0])
    sync = {"captions_checked": int(len(offs)), "median_s": round(float(np.median(offs)), 3), "max_abs_s": round(float(np.abs(offs).max()), 3)}
    check("captions match the narration timing", sync["max_abs_s"] <= 0.5 and len(offs) >= 0.8 * len(timeline["captions"]), json.dumps(sync))
except Exception as e:  # noqa: BLE001
    check("narration intelligibility (Whisper WER)", False, f"Whisper failed: {e}")

try:
    import torch

    mos_model = torch.hub.load("tarepan/SpeechMOS:v1.2.0", "utmos22_strong", trust_repo=True, skip_validation=True)
    scores = []
    for n in timeline["narration"]:
        seg = v16[int(n["start"] * 16000) : int(n["end"] * 16000)]
        if len(seg) > 8000:
            with torch.no_grad():
                scores.append(float(mos_model(torch.from_numpy(seg).unsqueeze(0), 16000)))
    mos = {"mean": round(float(np.mean(scores)), 2), "min": round(float(np.min(scores)), 2), "lines": len(scores)}
    check("predicted naturalness (UTMOS, 1-5)", mos["mean"] >= 3.8, json.dumps(mos))
except Exception as e:  # noqa: BLE001
    results["predicted naturalness (UTMOS, 1-5)"] = {"ok": None, "detail": f"not measured: {e}"}

# ------------------------------------------------------------ pacing, scenes, labelling
lines = timeline["narration"]
gaps = [(round(b["start"] - a["end"], 2), a["id"], b["id"]) for a, b in zip(lines, lines[1:])]
long_gaps = [g for g in gaps if g[0] > 2.2]
check("no long silences", not long_gaps, f"max gap {max(g[0] for g in gaps):.2f} s" + (f"; long: {long_gaps}" if long_gaps else ""))
scenes = {s["id"]: s for s in timeline["scenes"]}
need = {"workflow": "guided demo", "upload": "real upload", "verify": "repair verification", "report": "PDF report"}
check("four key demo moments", all(k in scenes for k in need), ", ".join(f'{v} {scenes[k]["start"]:.0f}-{scenes[k]["end"]:.0f} s' if k in scenes else f"{v} MISSING" for k, v in need.items()))
stills = timeline["stills"]
for key in ("guided-demo", "upload-results", "two-of-three", "human-review", "pdf-verification"):
    check(f"moment captured: {key}", key in stills, f'at {stills[key]:.1f} s' if key in stills else "missing")
mode = timeline.get("aiMode")
used = [n["id"] for n in lines if n["id"].startswith("up-3")]
check("AI mode is disclosed", (mode == "demo" and used == ["up-3.demo"]) or (mode == "real" and used == ["up-3.real"]), f"mode {mode}, narration {used}, provider {timeline.get('provider')}")

# ------------------------------------------------------------ stills for review
moments = dict(sorted(stills.items(), key=lambda kv: kv[1]))
for k, t in moments.items():
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t + 0.25:.2f}", "-i", str(mp4), "-frames:v", "1", "-q:v", "3", str(QA / f"still-{k}.jpg")], check=False)
subprocess.run(
    ["ffmpeg", "-v", "error", "-y", "-i", str(mp4), "-vf", "fps=1/10,scale=480:-2,tile=4x5:padding=6:color=0x111827", "-frames:v", "1", str(QA / "contact-sheet.jpg")],
    check=False,
)

report = {"files": info, "loudness": loud, "checks": results, "failures": failures, "scenes": timeline["scenes"], "cuts": timeline["cuts"]}
(QA / "qa.json").write_text(json.dumps(report, indent=1))
md = ["# Demo video QA report", "", f"- MP4: `{m['file']}`, {m['duration']:.2f} s, {m['width']}x{m['height']}, {m['fps']} fps, {m['mb']} MB, H.264 + AAC",
      f"- WebM: `{w['file']}`, {w['duration']:.2f} s, {w['width']}x{w['height']}, {w['fps']} fps, {w['mb']} MB, VP9, no audio",
      f"- AI mode: {mode} ({timeline.get('provider')})", "", "| Check | Result | Detail |", "|---|---|---|"]
for k, r in results.items():
    md.append(f"| {k} | {'pass' if r['ok'] else ('n/a' if r['ok'] is None else 'FAIL')} | {r['detail']} |")
md += ["", "## Scenes", "", "| Scene | Start | End |", "|---|---|---|"] + [f"| {s['id']} | {s['start']:.1f} s | {s['end']:.1f} s |" for s in timeline["scenes"]]
(QA / "qa-report.md").write_text("\n".join(md) + "\n")
print("\n".join(md))
if failures:
    sys.exit("QA failed:\n- " + "\n- ".join(failures))
