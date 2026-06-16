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
