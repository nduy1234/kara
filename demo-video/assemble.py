#!/usr/bin/env python3
"""Edit the recording into the final video.

Inputs: the recorder output (frames, marks, pointer track), the narration lines from the TTS step
and narration.json. Steps:
  1. Map recording time to video time, dropping the cut waits.
  2. Build a constant 30 fps frame sequence and draw the cursor and click ripples onto it.
  3. Lay each narration line at the moment its screen action started; normalise so the stereo
     mix plays at -14 LUFS (YouTube's playback reference), with a -1.5 dBFS peak limiter.
  4. Add a quiet generated ambient pad (original, license-free) that ducks under the voice.
  5. Write captions (SRT, VTT, and ASS for burning in).
  6. Encode the narrated MP4 (H.264/AAC) and the voiceless captioned WebM (VP9) in one pass.

Output in $OUT: <name>.mp4, <name>-captions-no-voice.webm, <name>-narration.wav, <name>.srt,
<name>.vtt, timeline.json.
"""

import bisect
import difflib
import json
import math
import os
import re
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import pyloudnorm as pyln
import soundfile as sf
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import minimum_filter1d, uniform_filter1d
from scipy.signal import fftconvolve, lfilter, resample_poly

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
REC = Path(os.environ.get("REC_DIR", HERE / "out" / "record"))
TTS = Path(os.environ.get("TTS_DIR", HERE / "out" / "tts"))
OUT = Path(os.environ.get("OUT", HERE / "out" / "final"))
NAME = os.environ.get("VIDEO_NAME", "PhantomInspect-demo")
MUSIC = os.environ.get("MUSIC", "1") != "0"
FPS = 30
W, H = 1920, 1080
SR = 48000
WORK = OUT / "work"
WORK.mkdir(parents=True, exist_ok=True)
started = time.time()


def log(*a):
    print(f"[{time.time() - started:6.1f}s]", *a, flush=True)


doc = json.loads((REC / "marks.json").read_text())
marks, t0 = doc["marks"], doc["t0"]
frames = [json.loads(line) for line in (REC / "frames.jsonl").read_text().splitlines() if line.strip()]
tts = json.loads((TTS / "tts.json").read_text())
script = json.loads((HERE / "narration.json").read_text())

# ------------------------------------------------------------------ 1. timeline
pauses, p_start = [], None
for m in marks:
    if m["type"] == "pause":
        p_start = m["t"]
    elif m["type"] == "resume" and p_start is not None:
        pauses.append((p_start, m["t"]))
        p_start = None
end_t = next(m["t"] for m in reversed(marks) if m["type"] == "end")


def v_of(t):
    """Recording (wall clock) time to video time."""
    cut = 0.0
    for a, b in pauses:
        if t >= b:
            cut += b - a
        elif t > a:
            cut += t - a
    return t - t0 - cut


def r_of(v):
    """Video time to recording time (skips the cut intervals)."""
    r = t0 + v
    for a, b in pauses:
        if r >= a:
            r += b - a
        else:
            break
    return r


total = v_of(end_t)
n_frames = int(round(total * FPS))
total = n_frames / FPS
log(f"video {total:.2f} s, {n_frames} frames, {len(pauses)} cuts ({sum(b - a for a, b in pauses):.1f} s removed)")

offsets = [f["t"] - f["ts"] for f in frames if f.get("ts")]
off = float(np.median(offsets)) if offsets else 0.0
ftimes = [(f["ts"] + off) if f.get("ts") else f["t"] for f in frames]
order = sorted(range(len(frames)), key=lambda i: ftimes[i])
ftimes = [ftimes[i] for i in order]
ffiles = [REC / "frames" / f"{frames[i]['i']:06d}.jpg" for i in order]

# ------------------------------------------------------------------ 2. cursor
pointer = sorted(doc.get("pointer", []))
p_t = [p[0] for p in pointer]
vis_marks = [(m["t"], bool(m["on"])) for m in marks if m["type"] == "cursor"]
clicks = [(m["t"], m["x"], m["y"]) for m in marks if m["type"] == "click"]


def cursor_pos(r):
    if not pointer:
        return 1180.0, 640.0
    k = bisect.bisect_right(p_t, r) - 1
    if k < 0:
        return pointer[0][1], pointer[0][2]
    if k + 1 >= len(pointer):
        return pointer[k][1], pointer[k][2]
    (ta, xa, ya), (tb, xb, yb) = pointer[k], pointer[k + 1]
    u = 0.0 if tb <= ta else min(1.0, (r - ta) / (tb - ta))
    return xa + (xb - xa) * u, ya + (yb - ya) * u


def cursor_alpha(r, fade=0.16):
    state, since = False, -1e9
    for t, on in vis_marks:
        if t > r:
            break
        if on != state:
            state, since = on, t
    k = min(1.0, (r - since) / fade)
    return k if state else 1.0 - k if since > -1e8 else 0.0


def make_sprite(scale=1.0, size=34):
    """Arrow cursor (same outline as the macOS-style pointer), anti-aliased, with a soft shadow."""
    ss = 8
    S = int(size * ss)
    pts = [(3, 2.5), (3, 24), (8.6, 18.9), (12.4, 27.2), (16.3, 25.4), (12.6, 17.3), (20, 17.3)]
    k = size / 30 * ss * scale
    poly = [(x * k, y * k) for x, y in pts]
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    shadow = Image.new("L", (S, S), 0)
    ImageDraw.Draw(shadow).polygon([(x + 1.5 * ss, y + 2.5 * ss) for x, y in poly], fill=150)
    shadow = shadow.filter(ImageFilter.GaussianBlur(2.2 * ss))
    img.paste((5, 8, 15, 255), (0, 0), shadow)
    d = ImageDraw.Draw(img)
    d.polygon(poly, fill=(5, 8, 15, 255))
    inner = [(x, y) for x, y in poly]
    # inset the white fill to leave a dark outline about 1.6 px wide
    cx = sum(x for x, _ in inner) / len(inner)
    cy = sum(y for _, y in inner) / len(inner)
    inset = 1.7 * ss
    shrink = [(x + (cx - x) * inset / max(1, math.hypot(cx - x, cy - y)), y + (cy - y) * inset / max(1, math.hypot(cx - x, cy - y))) for x, y in inner]
    d.polygon(shrink, fill=(255, 255, 255, 255))
    img = img.resize((size, size), Image.LANCZOS)
    arr = np.asarray(img).astype(np.float32) / 255.0
    hot = (3 * size / 30 * scale, 2.5 * size / 30 * scale)
    return arr[..., :3] * 255.0, arr[..., 3:4], hot


SPRITE = make_sprite(1.0)
SPRITE_DOWN = make_sprite(0.86)
RING_R = 34
yy, xx = np.mgrid[-RING_R - 4 : RING_R + 5, -RING_R - 4 : RING_R + 5].astype(np.float32)
RING_D = np.sqrt(xx**2 + yy**2)
VOLT = np.array([62, 171, 255], np.float32)


def blend(frame, rgb, alpha, x, y):
    h, w = alpha.shape[:2]
    x0, y0 = int(round(x)), int(round(y))
    xa, ya, xb, yb = max(0, x0), max(0, y0), min(W, x0 + w), min(H, y0 + h)
    if xa >= xb or ya >= yb:
        return
    sub = frame[ya:yb, xa:xb].astype(np.float32)
    a = alpha[ya - y0 : yb - y0, xa - x0 : xb - x0]
    c = rgb[ya - y0 : yb - y0, xa - x0 : xb - x0]
    frame[ya:yb, xa:xb] = (sub * (1 - a) + c * a).astype(np.uint8)


def draw_ripple(frame, cx, cy, p):
    radius = 8 + (RING_R - 8) * (1 - (1 - p) ** 2)
    fade = (1 - p) ** 1.3
    ring = np.clip(1.6 - np.abs(RING_D - radius), 0, 1) * 0.95 * fade
    fill = (RING_D < radius).astype(np.float32) * 0.16 * fade
    a = np.clip(ring + fill, 0, 1)[..., None]
    rgb = np.broadcast_to(VOLT, a.shape[:2] + (3,))
    blend(frame, rgb, a, cx - RING_R - 4, cy - RING_R - 4)


# ------------------------------------------------------------------ 3. narration
cue_marks = [m for m in marks if m["type"] == "cue"]
n_samples = int(round(total * SR))
voice = np.zeros(n_samples + SR, np.float32)
placed = []
for m in cue_marks:
    c = tts["cues"][m["id"]]
    a, sr = sf.read(TTS / c["file"], dtype="float32")
    if a.ndim > 1:
        a = a.mean(axis=1)
    a = resample_poly(a, SR, sr).astype(np.float32)
    v = v_of(m["t"])
    s = int(round(v * SR))
    voice[s : s + len(a)] += a[: max(0, len(voice) - s)]
    placed.append({"id": m["id"], "start": round(v, 3), "end": round(v + len(a) / SR, 3), "text": c["text"]})
voice = voice[:n_samples]


def limiter(x, ceiling_db=-1.5, look_ms=3.0, release_ms=90.0):
    """Peak limiter: gain is lowered a few ms before each peak and recovers smoothly."""
    ceiling = 10 ** (ceiling_db / 20)
    need = np.minimum(1.0, ceiling / np.maximum(np.abs(x), 1e-9))
    look = int(SR * look_ms / 1000)
    need = minimum_filter1d(need, size=2 * look + 1)
    rel = math.exp(-1.0 / (SR * release_ms / 1000))
    out = np.empty(len(need), np.float32)
    cur = 1.0
    for i, v in enumerate(need.tolist()):
        cur = v if v < cur else v + (cur - v) * rel
        out[i] = cur
    out = np.minimum(out, uniform_filter1d(out, size=look))
    return np.clip(x * out, -ceiling, ceiling)


TARGET_LUFS = -14.0  # the stereo mix; YouTube plays louder videos quieter and does not raise quiet ones
MUSIC_LUFS = TARGET_LUFS - 14.0  # the pad sits 14 dB under the voice before ducking
meter = pyln.Meter(SR)


def heard_lufs(mono):
    """Loudness of the voice as played: the same signal on both stereo channels reads 3 dB above mono."""
    return meter.integrated_loudness(np.stack([mono, mono], axis=1).astype(np.float64))


gain_db = TARGET_LUFS - heard_lufs(voice)
voice *= 10 ** (gain_db / 20)
raw_peak = 20 * np.log10(np.abs(voice).max() + 1e-9)
for _ in range(3):  # limiting lowers loudness slightly; re-aim at the target
    voice = limiter(voice)
    trim_db = TARGET_LUFS - heard_lufs(voice)
    if abs(trim_db) < 0.2:
        break
    voice *= 10 ** (trim_db / 20)
voice = limiter(voice)
log(
    f"narration: {len(placed)} lines, gain {gain_db:+.1f} dB to {TARGET_LUFS:.0f} LUFS (stereo), peak {raw_peak:.1f} dBFS "
    f"before limiting, {20 * np.log10(np.abs(voice).max() + 1e-9):.1f} dBFS after, {heard_lufs(voice):.1f} LUFS"
)
sf.write(OUT / f"{NAME}-narration.wav", voice, SR, subtype="PCM_24")

# ------------------------------------------------------------------ 4. music bed (generated here)


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def make_music(seconds):
    rng = np.random.default_rng(7)
    n = int(seconds * SR) + SR
    out = np.zeros((2, n), np.float32)
    beat = 60 / 72
    bar = 4 * beat
    chord_len = 2 * bar
    prog = [
        [36, 55, 59, 62, 64],  # Cmaj9
        [33, 52, 55, 59, 60],  # Am9
        [41, 52, 57, 60, 67],  # Fmaj9
        [43, 50, 55, 57, 62],  # G6sus
    ]
    start, k = 0.0, 0
    while start < seconds:
        notes = prog[k % len(prog)]
        dur = chord_len + 3.0
        s0 = int(start * SR)
        s1 = min(n, s0 + int(dur * SR))
        tt = np.arange(s1 - s0, dtype=np.float32) / SR
        env = np.minimum(1.0, tt / 2.0) * np.clip((dur - tt) / 3.0, 0, 1)
        env = env**1.5
        for i, note in enumerate(notes):
            f = midi(note)
            amp = 0.30 if i == 0 else 0.11
            harmonics = 2 if i == 0 else 4
            for ch, det in ((0, -0.0022), (1, 0.0022)):
                wave = np.zeros_like(tt)
                for h in range(1, harmonics + 1):
                    if f * h > 3200:
                        break
                    wave += np.sin(2 * np.pi * f * (1 + det) * h * tt + rng.uniform(0, 2 * np.pi)) / h**1.7
                lfo = 1 + 0.12 * np.sin(2 * np.pi * (0.07 + 0.03 * i) * tt + rng.uniform(0, 6.28))
                out[ch, s0:s1] += amp * env * wave * lfo
        # soft high "glass" notes on beats 1 and 3, very quiet
        for b in (0, 2, 4, 6):
            note = notes[1 + (b // 2) % 4] + 24
            bs = s0 + int(b * beat * SR)
            if bs >= n:
                break
            bl = min(n - bs, int(2.4 * SR))
            bt = np.arange(bl, dtype=np.float32) / SR
            bell = np.sin(2 * np.pi * midi(note) * bt) * np.exp(-bt * 2.2) * (1 - np.exp(-bt * 60))
            pan = 0.35 + 0.3 * ((b // 2) % 2)
            out[0, bs : bs + bl] += 0.025 * bell * (1 - pan)
            out[1, bs : bs + bl] += 0.025 * bell * pan
        start += chord_len
        k += 1
    # gentle low-pass and a long, dark reverb
    b1 = 1 - math.exp(-2 * math.pi * 2400 / SR)
    out = lfilter([b1], [1, b1 - 1], out, axis=1).astype(np.float32)
    ir_len = int(3.2 * SR)
    it = np.arange(ir_len) / SR
    ir = rng.standard_normal((2, ir_len)).astype(np.float32) * np.exp(-it * 2.1)
    ir = lfilter([0.08], [1, -0.92], ir, axis=1).astype(np.float32)
    ir /= np.abs(ir).sum(axis=1, keepdims=True) / 6
    wet = np.stack([fftconvolve(out[c], ir[c])[:n] for c in range(2)]).astype(np.float32)
    mix = 0.62 * out + 0.38 * wet
    return mix


if MUSIC:
    music = make_music(total)[:, :n_samples]
    music_lufs = meter.integrated_loudness(music.T.astype(np.float64))
    music *= 10 ** ((MUSIC_LUFS - music_lufs) / 20)
    # duck 7 dB under the voice (fast attack, slow release)
    env = np.abs(voice)
    win = int(0.03 * SR)
    env = np.convolve(env, np.ones(win) / win, mode="same")
    active = (env > 10 ** (-45 / 20)).astype(np.float32)
    duck = np.zeros_like(active)
    att, rel = 1 - math.exp(-1 / (0.08 * SR)), 1 - math.exp(-1 / (0.6 * SR))
    duck = lfilter([rel], [1, rel - 1], active)  # smooth release
    duck = np.maximum(duck, lfilter([att], [1, att - 1], active))
    gain = 10 ** (-7.0 * np.clip(duck, 0, 1) / 20)
    fade = np.ones(n_samples, np.float32)
    fi, fo = int(1.5 * SR), int(3.0 * SR)
    fade[:fi] = np.linspace(0, 1, fi)
    fade[-fo:] = np.linspace(1, 0, fo)
    music = np.pad(music, ((0, 0), (0, max(0, n_samples - music.shape[1]))))[:, :n_samples]
    music = music * gain[:n_samples] * fade
    log(f"music: generated pad at {MUSIC_LUFS:.0f} LUFS before ducking, -7 dB more under the voice")
else:
    music = np.zeros((2, n_samples), np.float32)

mix = np.stack([voice, voice]) + music
sf.write(WORK / "mix.wav", mix.T, SR, subtype="FLOAT")

# ------------------------------------------------------------------ 5. captions


def norm(w):
    return re.sub(r"[^a-z0-9]", "", w.lower())


def split_caption(text, max_chars=84):
    clauses = re.findall(r"[^,.;:?!]+[,.;:?!]*", text)
    clauses = [c.strip() for c in clauses if c.strip()]
    chunks, cur = [], ""
    for cl in clauses:
        trial = (cur + " " + cl).strip()
        if len(trial) <= max_chars:
            cur = trial
            continue
        if cur:
            chunks.append(cur)
        cur = cl
        while len(cur) > max_chars:  # a single long clause: split near the middle
            words = cur.split()
            half = len(cur) / 2
            acc, cut = 0, 1
            for i, w in enumerate(words):
                acc += len(w) + 1
                if acc >= half:
                    cut = i + 1
                    break
            chunks.append(" ".join(words[:cut]))
            cur = " ".join(words[cut:])
    if cur:
        chunks.append(cur)
    # merge a very short tail into the previous chunk when it still fits two lines
    if len(chunks) > 1 and len(chunks[-1]) < 18 and len(chunks[-2]) + len(chunks[-1]) + 1 <= max_chars + 10:
        chunks[-2:] = [chunks[-2] + " " + chunks[-1]]
    return chunks


def two_lines(text, line_max=44):
    if len(text) <= line_max:
        return [text]
    words = text.split()
    best, best_cost = None, 1e9
    for i in range(1, len(words)):
        a, b = " ".join(words[:i]), " ".join(words[i:])
        cost = abs(len(a) - len(b)) - (16 if re.search(r"[,.;:?!]$", words[i - 1]) else 0)
        if max(len(a), len(b)) > line_max + 8:
            cost += 50
        if cost < best_cost:
            best, best_cost = [a, b], cost
    return best


def word_times(caption_words, tts_words):
    cap = [norm(w) for w in caption_words]
    spk = [norm(w["w"]) for w in tts_words]
    times = [None] * len(cap)
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, cap, spk, autojunk=False).get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                w = tts_words[j1 + k]
                times[i1 + k] = (w["s"], w["e"])
        elif tag == "replace":
            for k in range(i2 - i1):
                ja = j1 + (k * (j2 - j1)) // (i2 - i1)
                jb = j1 + ((k + 1) * (j2 - j1) + (i2 - i1) - 1) // (i2 - i1) - 1
                times[i1 + k] = (tts_words[ja]["s"], tts_words[max(ja, jb)]["e"])
    # fill gaps by interpolation
    known = [i for i, t in enumerate(times) if t]
    for i, t in enumerate(times):
        if t:
            continue
        prev = max([k for k in known if k < i], default=None)
        nxt = min([k for k in known if k > i], default=None)
        s = times[prev][1] if prev is not None else 0.0
        e = times[nxt][0] if nxt is not None else s + 0.3
        times[i] = (s, e)
    return times


captions = []
for p in placed:
    c = tts["cues"][p["id"]]
    words = c["words"] or []
    chunks = split_caption(c["text"])
    all_words = c["text"].split()
    times = word_times(all_words, words) if words else None
    pos = 0
    for ch in chunks:
        n = len(ch.split())
        if times:
            s, e = times[pos][0], times[pos + n - 1][1]
        else:
            dur = p["end"] - p["start"]
            s, e = dur * pos / len(all_words), dur * (pos + n) / len(all_words)
        pos += n
        captions.append({"start": p["start"] + s, "end": p["start"] + e, "lines": two_lines(ch), "cue": p["id"]})
captions.sort(key=lambda c: c["start"])
for i, c in enumerate(captions):
    c["start"] = max(0.0, c["start"] - 0.08)
    nxt = captions[i + 1]["start"] - 0.08 if i + 1 < len(captions) else total
    c["end"] = min(max(c["end"] + 0.35, c["start"] + 0.9), nxt - 0.04, total)


def ts(t, sep=","):
    ms = int(round(t * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d}{sep}{ms % 1000:03d}"


srt = "".join(f"{i + 1}\n{ts(c['start'])} --> {ts(c['end'])}\n" + "\n".join(c["lines"]) + "\n\n" for i, c in enumerate(captions))
(OUT / f"{NAME}.srt").write_text(srt, encoding="utf-8")
vtt = "WEBVTT\n\n" + "".join(
    f"{ts(c['start'], '.')} --> {ts(c['end'], '.')}\n" + "\n".join(c["lines"]) + "\n\n" for c in captions
)
(OUT / f"{NAME}.vtt").write_text(vtt, encoding="utf-8")

# Fonts for the burned-in text: the app's own Inter and Space Grotesk, instanced at weight 600.
FONTS = WORK / "fonts"
FONTS.mkdir(exist_ok=True)


def instance_font(src, family, weight):
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    font = TTFont(src)
    if "fvar" in font:
        font = instancer.instantiateVariableFont(font, {"wght": weight})
    font.flavor = None
    name = font["name"]
    for rec in list(name.names):
        if rec.nameID in (1, 2, 3, 4, 6, 16, 17):
            name.removeNames(nameID=rec.nameID)
    for nid, val in ((1, family), (2, "Regular"), (3, family), (4, family), (6, family.replace(" ", ""))):
        name.setName(val, nid, 3, 1, 0x409)
        name.setName(val, nid, 1, 0, 0)
    font["OS/2"].usWeightClass = 400
    font.save(FONTS / f"{family.replace(' ', '')}.ttf")


instance_font(ROOT / "src/app/fonts/inter-latin.woff2", "PI Caption", 600)
instance_font(ROOT / "src/app/fonts/space-grotesk-latin.woff2", "PI Display", 600)


def ass_ts(t):
    cs = int(round(t * 100))
    return f"{cs // 360000}:{cs // 6000 % 60:02d}:{cs // 100 % 60:02d}.{cs % 100:02d}"


def ass_text(s):
    return s.replace("\\", "/").replace("{", "(").replace("}", ")")


labels = []
scene_v = {m["id"]: v_of(m["t"]) for m in marks if m["type"] == "scene"}
scene_order = sorted(scene_v.items(), key=lambda kv: kv[1])
scene_end = {sid: (scene_order[i + 1][1] if i + 1 < len(scene_order) else total) for i, (sid, _) in enumerate(scene_order)}
stills = {m["name"]: v_of(m["t"]) for m in marks if m["type"] == "still"}
if "upload-results" in stills:
    real = doc.get("aiMode") == "real"
    model = (doc.get("provider") or {}).get("model", "")
    text = f"REAL AI RESULTS \u00b7 Google Gemini \u00b7 {model}" if real else "SIMULATED RESULTS \u00b7 Demo mode, no AI key configured"
    labels.append(("Real" if real else "Sim", stills["upload-results"] - 2.2, scene_end.get("upload", total) - 0.6, text))
for m in marks:
    if m["type"] == "label":
        labels.append(("Note", v_of(m["t"]), v_of(m["t"]) + float(m.get("dur", 3)), m["text"]))

ass = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 2
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,PI Caption,42,&H00FFFFFF,&H00FFFFFF,&H22140C08,&H00000000,0,0,0,0,100,100,0.2,0,3,13,0,2,200,200,46,1
Style: Sim,PI Caption,25,&H0010141A,&H0010141A,&H000BB5F5,&H00000000,0,0,0,0,100,100,1.2,0,3,9,0,8,0,0,14,1
Style: Real,PI Caption,25,&H0010141A,&H0010141A,&H0080D34A,&H00000000,0,0,0,0,100,100,1.2,0,3,9,0,8,0,0,14,1
Style: Note,PI Caption,28,&H00FFFFFF,&H00FFFFFF,&H33241A10,&H00000000,0,0,0,0,100,100,0.2,0,3,11,0,8,0,0,70,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
for c in captions:
    body = "\\N".join(ass_text(x) for x in c["lines"])
    ass += f"Dialogue: 0,{ass_ts(c['start'])},{ass_ts(c['end'])},Caption,,0,0,0,,{{\\fad(90,110)}}{body}\n"
for style, s, e, text in labels:
    ass += f"Dialogue: 1,{ass_ts(max(0, s))},{ass_ts(e)},{style},,0,0,0,,{{\\fad(220,220)}}{ass_text(text)}\n"
(WORK / "overlay.ass").write_text(ass, encoding="utf-8")
log(f"captions: {len(captions)} cues; labels: {len(labels)}")

# ------------------------------------------------------------------ 6. frames → encoders
mp4 = OUT / f"{NAME}.mp4"
webm = OUT / f"{NAME}-captions-no-voice.webm"
vf = (
    f"ass={WORK / 'overlay.ass'}:fontsdir={FONTS},"
    "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,split=2[v1][v2]"
)
cmd = [
    "ffmpeg", "-v", "error", "-stats", "-y",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
    "-i", str(WORK / "mix.wav"),
    "-filter_complex", f"[0:v]{vf};[1:a]alimiter=limit=0.84:attack=4:release=60:level=0,aresample=48000[a]",
    "-map", "[v1]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-profile:v", "high", "-level:v", "4.1",
    "-g", "60", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
    "-c:a", "aac", "-b:a", "192k", "-ac", "2", "-movflags", "+faststart", "-shortest",
    "-metadata", "title=PhantomInspect: From Construction Walkthroughs to Verified Repairs",
    str(mp4),
    "-map", "[v2]", "-an",
    "-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-row-mt", "1", "-tile-columns", "2",
    "-deadline", "good", "-cpu-used", "4", "-g", "120",
    "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
    "-metadata", "title=PhantomInspect demo (captions, no narration)",
    str(webm),
]
enc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
cache_idx, base = -1, None
for n in range(n_frames):
    r = r_of(n / FPS)
    idx = max(0, bisect.bisect_right(ftimes, r) - 1)
    if idx != cache_idx:
        base = np.asarray(Image.open(ffiles[idx]).convert("RGB"))
        if base.shape[:2] != (H, W):
            base = np.asarray(Image.fromarray(base).resize((W, H), Image.LANCZOS))
        cache_idx = idx
    alpha = cursor_alpha(r)
    ripples = [(t, x, y) for t, x, y in clicks if 0 <= r - t < 0.55]
    if alpha > 0.01 or ripples:
        frame = base.copy()
        for t, x, y in ripples:
            draw_ripple(frame, x, y, (r - t) / 0.55)
        if alpha > 0.01:
            x, y = cursor_pos(r)
            pressed = any(0 <= r - t < 0.14 for t, _, _ in clicks)
            rgb, a, (hx, hy) = SPRITE_DOWN if pressed else SPRITE
            blend(frame, rgb, a * alpha, x - hx, y - hy)
    else:
        frame = base
    enc.stdin.write(frame.tobytes())
    if n % (FPS * 20) == 0:
        log(f"frame {n}/{n_frames}")
enc.stdin.close()
if enc.wait() != 0:
    sys.exit("ffmpeg failed")

timeline = {
    "duration": total,
    "fps": FPS,
    "cuts": [{"at": round(v_of(a), 2), "removed": round(b - a, 2)} for a, b in pauses],
    "scenes": [{"id": sid, "start": round(v, 2), "end": round(scene_end[sid], 2)} for sid, v in scene_order],
    "stills": {k: round(v, 2) for k, v in stills.items()},
    "narration": placed,
    "captions": captions,
    "aiMode": doc.get("aiMode"),
    "provider": doc.get("provider"),
    "music": MUSIC,
}
(OUT / "timeline.json").write_text(json.dumps(timeline, indent=1))
log(f"done: {mp4.name} {mp4.stat().st_size / 1e6:.1f} MB, {webm.name} {webm.stat().st_size / 1e6:.1f} MB")
