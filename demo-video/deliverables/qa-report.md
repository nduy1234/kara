# Demo video QA report

- MP4: `PhantomInspect-demo.mp4`, 159.70 s, 1920x1080, 30.0 fps, 42.2 MB, H.264 + AAC
- WebM: `PhantomInspect-demo-captions-no-voice.webm`, 159.70 s, 1920x1080, 30.0 fps, 15.8 MB, VP9, no audio
- AI mode: demo ({'active': 'demo', 'model': 'demo-v2', 'isRealAI': False})

| Check | Result | Detail |
|---|---|---|
| mp4 decodes cleanly | pass | no decoder errors |
| webm decodes cleanly | pass | no decoder errors |
| duration under 3:00 | pass | 159.70 s (2:39.70) |
| 1080p | pass | MP4 1920x1080, WebM 1920x1080 |
| 30 fps | pass | MP4 30.0, WebM 30.0 |
| MP4 has narration audio | pass | [{'codec': 'aac', 'channels': 2, 'rate': '48000'}] |
| WebM has no audio | pass | no audio stream |
| WebM matches the MP4 length | pass | 159.70 s vs 159.70 s |
| loudness | pass | {"integrated_lufs": -14.2, "lra_lu": 3.6, "true_peak_dbfs": -1.2} |
| narration intelligibility (Whisper WER) | pass | 0.003 over 375 words |
| captions match the narration timing | pass | {"captions_checked": 41, "median_s": 0.122, "max_abs_s": 0.45} |
| predicted naturalness (UTMOS, 1-5) | pass | {"mean": 4.45, "min": 4.32, "lines": 27} |
| no long silences | pass | max gap 1.93 s |
| four key demo moments | pass | guided demo 17-47 s, real upload 47-78 s, repair verification 78-126 s, PDF report 126-149 s |
| moment captured: guided-demo | pass | at 44.1 s |
| moment captured: upload-results | pass | at 60.4 s |
| moment captured: two-of-three | pass | at 97.6 s |
| moment captured: human-review | pass | at 116.9 s |
| moment captured: pdf-verification | pass | at 136.1 s |
| AI mode is disclosed | pass | mode demo, narration ['up-3.demo'], provider {'active': 'demo', 'model': 'demo-v2', 'isRealAI': False} |

## Scenes

| Scene | Start | End |
|---|---|---|
| intro | 0.0 s | 16.7 s |
| workflow | 16.7 s | 47.2 s |
| upload | 47.2 s | 78.1 s |
| verify | 78.1 s | 125.6 s |
| report | 125.6 s | 149.0 s |
| outro | 149.0 s | 159.7 s |
