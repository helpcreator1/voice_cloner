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
4. Poll `GET /v1/voices/{id}` — ready when `fine_tuning.state.eleven_multilingual_v2 === "fine_tuned"`. Training is async and can take hours.

**How to apply / gotchas:**
- PVC requires a high-tier PAID plan; on free/low plans the create/train calls fail.
- Match the success state **exactly** (`fine_tuned`). A broad regex (`/ready|done|complete/`) misreads in-progress states like `ready_for_training`.
- For large uploads (~100MB) stream the raw request body to a temp file and send via `fs.openAsBlob(path, {type})` — never buffer/base64 the whole thing.
- To smoke-test without a human recording: synthesize ≥30s of speech with TTS on a premade voice (e.g. Rachel `21m00Tcm4TlvDq8ikWAM`), then feed that mp3 to the PVC sample endpoint. PVC rejects non-speech (e.g. a sine tone).
