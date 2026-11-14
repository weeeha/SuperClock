import stack


def test_spoken_style_says_voice_and_forbids_markdown():
    s = stack.SPOKEN_STYLE.lower()
    assert "spoken" in s and "markdown" in s and "short" in s


def test_silence_policy_defaults(monkeypatch):
    monkeypatch.delenv("ENDPOINT_MIN_DELAY", raising=False)
    p = stack.silence_policy()
    assert p["turn_detection"] == "vad" and p["endpointing"]["min_delay"] == 0.5


def test_brain_points_at_openclaw_with_the_session_key(monkeypatch):
    monkeypatch.setattr(stack, "gateway_token", lambda: "t")
    llm = stack.build_brain("main", "superclock-fast")
    assert llm.model == "openclaw/main"
    opts = llm._opts  # LiveKit's OpenAI plugin keeps its options here in 1.8; adjust if renamed
    assert opts.user == "superclock:superclock-fast:main"


def test_markdown_and_emoji_never_reach_the_voice():
    # Lifey answered with **bold** in the 2026-11-14 measurements.
    assert stack.speakable("How about a **Sheet Pan** dinner? 🌱") == "How about a Sheet Pan dinner?"


def test_clip_pcm_is_cut_into_padded_20ms_frames():
    import clips
    frames = clips.pcm_to_frames(b"\x01\x00" * 600)  # 25 ms at 24 kHz
    assert len(frames) == 2
    assert all(f.samples_per_channel == 480 and f.sample_rate == 24000 for f in frames)


async def test_the_brain_is_never_retried(monkeypatch):
    # A retry on a keyed OpenClaw session hands Lifey the same turn twice.
    monkeypatch.setattr(stack, "gateway_token", lambda: "t")
    s = stack.build_session("main", "superclock-fast")
    assert s.conn_options.llm_conn_options.max_retry == 0


def test_interruption_never_uses_the_cloud_detector():
    # Left on auto, LiveKit Agents 1.8.12 tries LiveKit's hosted adaptive
    # interruption service (seen 2026-11-14); nothing of the clock's leaves the house.
    assert stack.silence_policy()["interruption"]["mode"] == "vad"
