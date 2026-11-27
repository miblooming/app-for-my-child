"""Current training presets and required offline voice range."""
DURATION_PRESETS = (30, 60, 100, 200, 300, 400, 500)
MAX_SECONDS = max(DURATION_PRESETS)
VOICE_CLIP_COUNT = MAX_SECONDS + 3
