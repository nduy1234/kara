#!/usr/bin/env python3
"""Narration: synthesize every line of narration.json with Kokoro-82M (Apache-2.0) on the CPU.

Each line is rendered separately so the recorder can start the matching screen action exactly when
the line starts. Leading and trailing silence is trimmed; word timestamps from Kokoro are kept for
timing actions and captions.

Output in $OUT (default demo-video/out/tts): cues/<id>.wav (24 kHz mono) and tts.json.
"""

import json
import os
import re
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch
from kokoro import KPipeline

HERE = Path(__file__).resolve().parent
OUT = Path(os.environ.get("OUT", HERE / "out" / "tts"))
(OUT / "cues").mkdir(parents=True, exist_ok=True)
SR = 24000

script = json.loads((HERE / "narration.json").read_text())
voice_cfg = script["voice"]
pipe = KPipeline(lang_code=voice_cfg.get("lang", "a"), repo_id=voice_cfg["model"])
voice = voice_cfg["voice"]
if isinstance(voice, dict):  # optional blend, e.g. {"am_puck": 0.6, "am_fenrir": 0.4}
    voice = sum(pipe.load_voice(name) * weight for name, weight in voice.items())
speed = float(voice_cfg.get("speed", 1.0))


def tts_text(text):
    for written, spoken in script.get("pronounce", {}).items():
        text = re.sub(rf"\b{re.escape(written)}\b", spoken, text)
    return text


def trim(audio, top_db=42.0, pad=0.03):
    """Indices of the first and last samples above -top_db relative to the peak (with padding)."""
    level = np.abs(audio)
    thresh = level.max() * 10 ** (-top_db / 20)
    idx = np.nonzero(level > thresh)[0]
    if not len(idx):
        return 0, len(audio)
    p = int(pad * SR)
    return max(0, idx[0] - p), min(len(audio), idx[-1] + p)


cues = {}
started = time.time()
for c in script["cues"]:
    key = c["id"] + (f".{c['variant']}" if c.get("variant") else "")
    spoken = tts_text(c.get("tts") or c["text"])
    parts, words, offset = [], [], 0.0
    for r in pipe(spoken, voice=voice, speed=float(c.get("speed", speed)), split_pattern=None):
        a = r.audio.detach().cpu().numpy() if hasattr(r.audio, "detach") else np.asarray(r.audio)
        for t in r.tokens or []:
            if getattr(t, "start_ts", None) is None:
                continue
            words.append({"w": t.text, "s": offset + float(t.start_ts), "e": offset + float(t.end_ts or t.start_ts)})
        parts.append(a.astype(np.float32))
        offset += len(a) / SR
    if not parts:
        sys.exit(f"Kokoro produced no audio for cue {key}")
    audio = np.concatenate(parts)
    a, b = trim(audio)
    audio = audio[a:b]
    shift = a / SR
    words = [
        {"w": w["w"], "s": round(max(0.0, w["s"] - shift), 3), "e": round(max(0.0, w["e"] - shift), 3)}
        for w in words
        if re.search(r"[A-Za-z0-9]", w["w"])
    ]
    path = OUT / "cues" / f"{key}.wav"
    sf.write(path, audio, SR, subtype="PCM_16")
    cues[key] = {
        "file": f"cues/{key}.wav",
        "duration": round(len(audio) / SR, 3),
        "text": c["text"],
        "spoken": spoken,
        "scene": c["scene"],
        "words": words,
    }
    print(f"{key:12s} {len(audio) / SR:5.2f} s  {len(words):3d} words  {spoken[:70]}")

meta = {
    "engine": "Kokoro-82M (hexgrad/kokoro, Apache-2.0)",
    "model": voice_cfg["model"],
    "voice": voice_cfg["voice"],
    "speed": speed,
    "sample_rate": SR,
    "torch": torch.__version__,
    "seconds_to_render": round(time.time() - started, 1),
    "cues": cues,
}
(OUT / "tts.json").write_text(json.dumps(meta, indent=1))
total = sum(c["duration"] for c in cues.values() if ".real" not in c["file"])
print(f"{len(cues)} lines, {total:.1f} s of narration (Demo-mode variant), rendered in {meta['seconds_to_render']} s")
