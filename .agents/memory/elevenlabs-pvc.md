---
name: ElevenLabs Professional Voice Cloning (PVC)
description: How PVC works on this account — the no-verification finding, the API flow, the terminal training state, and how to test it.
---

# ElevenLabs Professional Voice Cloning (PVC)

**No verification needed on this account.** Confirmed via live API probes: after uploading a valid sample, `requires_verification` stays `false` and `POST /v1/voices/pvc/{id}/train` returns `{"status":"ok"}`. PVC can be driven fully programmatically with no voice-verification step.

**Why:** the user wanted accurate cloning from large samples (≈1 hour / ~100MB) with "no voice verification at all". Instant cloning (`/v1/voices/add`) does not handle long samples well; PVC does, and on this plan it skips verification.

**Flow (server-side):**
1. `POST /v1/voices/pvc` `{name, language}` → returns `voice_id`
2. `POST /v1/voices/pvc/{id}/samples` — multipart field `files`; each sample must be **≥30s**
3. `POST /v1/voices/pvc/{id}/train`
4. Poll `GET /v1/voices/{id}` — the fine-tuned model key in `fine_tuning.state` varies by the voice's language, so treat the voice as ready once **any** state value equals `"fine_tuned"` (don't hardcode `eleven_multilingual_v2`). Training is async and can take hours.

**How to apply / gotchas:**
- PVC requires a high-tier PAID plan; on free/low plans the create/train calls fail.
- Match the success state **exactly** (`fine_tuned`). A broad regex (`/ready|done|complete/`) misreads in-progress states like `ready_for_training`.
- For large uploads (~100MB) stream the raw request body to a temp file and send via `fs.openAsBlob(path, {type})` — never buffer/base64 the whole thing.
- To smoke-test without a human recording: synthesize ≥30s of speech with TTS on a premade voice (e.g. Rachel `21m00Tcm4TlvDq8ikWAM`), then feed that mp3 to the PVC sample endpoint. PVC rejects non-speech (e.g. a sine tone).
- The declared `language` must match the language ACTUALLY SPOKEN in the sample. Upload English audio while declaring `ur` and the sample/train step returns a 400 "The language of the audio samples does not match the provided language." So a Sample-Language selector must reflect the recording, and you cannot smoke-test a non-`en` PVC happy path with an English synthetic sample — generate the sample in the same language you declare.
- Verified valid PVC `language` codes on this account include `ur` (Urdu) and `ps` (Pashto); create returns 200 for both.
- **Urdu is often detected as Hindi (`hi`).** Spoken Urdu and Hindi are near-identical, so ElevenLabs' sample-language check can reject a real Urdu recording declared as `ur` with the language-mismatch 400, yet accept the same file declared as `hi`. When a user's `ur` upload fails the language check, `hi` is the most likely working alternative.

## Training only starts AFTER the sample is processed (the `/train` timing trap)

Uploading a sample does not make a PVC voice trainable immediately. ElevenLabs first **processes** the uploaded audio (transcribe + slice into a dataset). While processing:
- `fine_tuning.is_allowed_to_fine_tune` = `false`
- `fine_tuning.dataset_duration_seconds` = `null`
- every `fine_tuning.state` value = `"not_started"`

Calling `POST /v1/voices/pvc/{id}/train` during this window returns `{"status":"ok"}` but is a **no-op** — fine-tuning does not begin. A ~1h sample can take many minutes to process. So the create flow's pattern of `create → upload → train` all in one synchronous request fires `/train` too early and, on its own, would leave the voice stuck "training" forever without ever fine-tuning.

**Why:** confirmed live — a 58-min sample sat with `is_allowed_to_fine_tune:false` + all `not_started` after train was called; re-calling train still returned ok and changed nothing while processing was incomplete.

**How to apply:** make the status poll self-healing. In `GET /voices`, when a training voice reports `is_allowed_to_fine_tune === true` AND no model state has left `"not_started"`, (re-)issue `/train`. It's idempotent (returns ok), so it's safe to call on every poll until a model state advances. This covers both possibilities (ElevenLabs may or may not auto-start after processing) without harm.

## A single very large sample can stall processing forever — split into ~10-min clips

One giant PVC sample (observed: a 58-min / 84MB single mp3) can get stuck in processing **indefinitely** — after ~22h it still had `samples[0].transcription:false`, `is_allowed_to_fine_tune:false`, `dataset_duration_seconds:null`, all states `not_started`, and NO error surfaced (`verification_failures:[]`, `message:{}`). The self-healing train-kick can't help because `is_allowed_to_fine_tune` never flips true.

**Why:** ElevenLabs' transcribe+slice step appears to choke on one oversized sample and never completes, with no failure signal.

**How to apply:** upload the recording as **several shorter clips** (≈10 min each) instead of one huge file — ElevenLabs processes many small samples far more reliably. The samples endpoint accepts repeated POSTs (one file per call) and appends; total dataset duration sums across them.

**Recovering audio without re-upload:** the original sample audio can be downloaded back from ElevenLabs via `GET /v1/voices/{voiceId}/samples/{sampleId}/audio` (returns the exact bytes). So a stuck clone can be rebuilt server-side: download the sample → `ffmpeg -f segment -segment_time 600 -c copy` to split → create a fresh PVC voice → upload each chunk → repoint the DB row to the new `voice_id` → delete the old stuck voice. (ffmpeg segment via `-c copy` is slow in this container and may exceed a 60s shell timeout mid-run, silently dropping the final chunk — verify the chunk durations SUM to the original and extract any missing tail with `-ss <offset> -i ... -c copy`.)
