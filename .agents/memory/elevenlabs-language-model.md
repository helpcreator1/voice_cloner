---
name: ElevenLabs TTS model & language support
description: Which ElevenLabs model to use for non-Western languages (Urdu/Pashto), the v3 char limit, and why model choice is silent-failure-prone.
---

# ElevenLabs TTS model & language support

**`eleven_multilingual_v2` does NOT support Urdu or Pashto.** It covers ~29 (mostly Western + a few major) languages. Feeding it Urdu/Pashto text does not error — it just mispronounces, reading the script with the wrong phonetics. That silent failure is the trap.

**Use `model_id: eleven_v3` for TTS** when any less-common language is in play. v3 supports 70+ languages (incl. Urdu `urd` and Pashto `pus`), auto-detects language from the text (no `language_code` param needed), and works on the standard `POST /v1/text-to-speech/{voice_id}` endpoint. Confirmed live on this account: v3 + Urdu returns real audio.

**Why this matters here:** the user's voice is ~99% Urdu. The app originally generated with multilingual_v2, which would have produced garbled Urdu. Switching the generation model to v3 is what makes the product actually work for them.

**How to apply / gotchas:**
- v3 caps each request at **5000 characters** (vs 40000 for Flash/Turbo). Enforce a maxLength so users get a clean validation error, not an opaque ElevenLabs 400.
- v3 is paid-only (this account is paid).
- For accent authenticity, set the PVC voice's `language` to the language actually spoken in the sample (e.g. `ur`). PVC accepts `ur` (Urdu) and `ps` (Pashto) on this account — both verified live (create → 200) — even though Urdu isn't in the Flash v2.5 language list. For the PVC `language` param use the 2-letter code (`ps`), not the 639-3 `pus`.
- PVC also VALIDATES that the declared `language` matches the sample's spoken language (mismatch → 400). See `elevenlabs-pvc.md`.
- Any voice (instant or professional) can generate in any v3-supported language; the text drives the language, the voice drives timbre/accent.
