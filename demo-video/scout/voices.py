#!/usr/bin/env python3
"""Scout: audition Kokoro-82M male voices with objective checks (the build cannot listen).

For each voice: UTMOS22 predicted naturalness (1-5), Whisper word error rate against the
script, speaking rate, median pitch. Writes $OUT/voices.md, voices.json and one WAV per voice.
"""

import json
import os
import re
import time
from pathlib import Path

import numpy as np
import soundfile as sf
import torch

OUT = Path(os.environ.get("OUT", "scout-voices"))
OUT.mkdir(parents=True, exist_ok=True)
TEXT = (
    "A contractor says the crack is fixed. But who actually checks? "
    "Phantom Inspect puts the original defect beside the repair evidence, and every repair gets one of three outcomes: "
    "visually verified, unresolved, or human review required."
)
VOICES = [
    "am_michael",
    "am_puck",
    "am_fenrir",
    "am_eric",
    "am_liam",
    "am_echo",
    "am_onyx",
    "am_adam",
    "bm_george",
    "bm_fable",
    "bm_lewis",
    "bm_daniel",
]
SPEEDS = {"am_michael@1.1": ("am_michael", 1.1), "am_fenrir@1.05": ("am_fenrir", 1.05), "am_puck@1.05": ("am_puck", 1.05)}
BLENDS = {
    "blend_michael60_puck40": [("am_michael", 0.6), ("am_puck", 0.4)],
    "blend_michael50_fenrir50": [("am_michael", 0.5), ("am_fenrir", 0.5)],
    "blend_puck60_fenrir40": [("am_puck", 0.6), ("am_fenrir", 0.4)],
}

from kokoro import KPipeline  # noqa: E402

pa = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
pb = KPipeline(lang_code="b", repo_id="hexgrad/Kokoro-82M", model=pa.model)


def synth(pipe, voice, speed=1.0):
    chunks, tokens, offset = [], [], 0.0
    for r in pipe(TEXT, voice=voice, speed=speed, split_pattern=None):
        a = r.audio.detach().cpu().numpy() if hasattr(r.audio, "detach") else np.asarray(r.audio)
        for t in r.tokens or []:
            if getattr(t, "start_ts", None) is not None:
                tokens.append({"w": t.text, "s": round(offset + t.start_ts, 3), "e": round(offset + (t.end_ts or t.start_ts), 3)})
        chunks.append(a)
        offset += len(a) / 24000
    return np.concatenate(chunks), tokens


results = []
for name in VOICES + list(BLENDS) + list(SPEEDS):
    t0 = time.time()
    if name in SPEEDS:
        audio, tokens = synth(pa, SPEEDS[name][0], SPEEDS[name][1])
    elif name in BLENDS:
        v = sum(pa.load_voice(n) * w for n, w in BLENDS[name])
        audio, tokens = synth(pa, v)
    else:
        audio, tokens = synth(pb if name.startswith("b") else pa, name)
    sf.write(OUT / f"{name}.wav", audio, 24000)
    results.append({"voice": name, "seconds": round(len(audio) / 24000, 2), "synth_s": round(time.time() - t0, 2), "tokens": tokens})
    print(name, results[-1]["seconds"], "s audio", results[-1]["synth_s"], "s synth", len(tokens), "timed tokens")

print("first voice tokens:", json.dumps(results[0]["tokens"][:12]))

# Whisper intelligibility (word error rate against the script)
words = lambda s: re.findall(r"[a-z']+", s.lower().replace("phantominspect", "phantom inspect"))


def wer(ref, hyp):
    r, h = words(ref), words(hyp)
    d = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(h) + 1):
            cur = min(d[j] + 1, d[j - 1] + 1, prev + (r[i - 1] != h[j - 1]))
            prev, d[j] = d[j], cur
    return d[len(h)] / max(1, len(r))


try:
    import librosa
    from faster_whisper import WhisperModel

    wm = WhisperModel("small.en", device="cpu", compute_type="int8")
    for r in results:
        y16, _ = librosa.load(OUT / f"{r['voice']}.wav", sr=16000)
        segs, _ = wm.transcribe(y16.astype(np.float32), beam_size=5, language="en")
        r["transcript"] = " ".join(s.text.strip() for s in segs)
        r["wer"] = round(wer(TEXT, r["transcript"]), 3)
except Exception as e:
    print("whisper failed:", e)

# UTMOS22 (strong) predicted MOS
try:
    import librosa

    mos = torch.hub.load("tarepan/SpeechMOS:v1.2.0", "utmos22_strong", trust_repo=True, skip_validation=True)
    for r in results:
        y, _ = librosa.load(OUT / f"{r['voice']}.wav", sr=16000)
        with torch.no_grad():
            r["utmos"] = round(float(mos(torch.from_numpy(y).unsqueeze(0), 16000)), 3)
except Exception as e:
    print("utmos failed:", e)

# Speaking rate and pitch
try:
    import librosa

    n_words = len(words(TEXT))
    for r in results:
        y, sr = librosa.load(OUT / f"{r['voice']}.wav", sr=24000)
        yt, _ = librosa.effects.trim(y, top_db=35)
        r["wpm"] = round(n_words / (len(yt) / sr) * 60, 1)
        f0, voiced, _ = librosa.pyin(yt, fmin=60, fmax=320, sr=sr, frame_length=2048)
        f0 = f0[voiced & ~np.isnan(f0)]
        r["f0_median_hz"] = round(float(np.median(f0)), 1) if len(f0) else None
        r["f0_spread_st"] = round(float(12 * np.log2(np.percentile(f0, 90) / np.percentile(f0, 10))), 2) if len(f0) else None
except Exception as e:
    print("pitch failed:", e)

(OUT / "voices.json").write_text(json.dumps(results, indent=2))
rows = sorted(results, key=lambda r: -(r.get("utmos") or 0))
lines = ["| voice | UTMOS | WER | wpm | F0 median Hz | F0 spread (semitones) | seconds |", "|---|---|---|---|---|---|---|"]
for r in rows:
    lines.append(
        f"| {r['voice']} | {r.get('utmos')} | {r.get('wer')} | {r.get('wpm')} | {r.get('f0_median_hz')} | {r.get('f0_spread_st')} | {r['seconds']} |"
    )
(OUT / "voices.md").write_text("\n".join(lines) + "\n")
print("\n".join(lines))
for r in rows:
    print(r["voice"], "::", r.get("transcript"))
