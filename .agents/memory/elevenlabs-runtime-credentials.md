---
name: ElevenLabs runtime credentials
description: How this app authenticates to ElevenLabs at runtime (bring-your-own-key in DB) and why managed-billing external API is not usable at runtime
---

# ElevenLabs runtime credentials

This app is a **bring-your-own-key template**. The ElevenLabs API key is stored in a
generic key-value `settings` table in Postgres and entered by the operator on the in-app
Settings page. This DB store is the **ONLY** source of the key — there is intentionally
**no `ELEVENLABS_API_KEY` env fallback**.

**Why:** The product is meant to be cloned/forked and self-run. A fresh clone must start
unconfigured so each operator supplies their own key (and so the "unconfigured" state is
real and testable). An env fallback would silently re-introduce a baked-in key. The key
is never sent to the browser — `GET /api/settings` only returns `{ elevenLabsConfigured }`.

**How to apply:** Resolve the key via the settings store (`getElevenLabsApiKey`), async,
per call (so a key saved at runtime works with no restart). When unset, throw/return a 503
telling the user to add a key on the Settings page. Do NOT add an env-var fallback or wire
it to a connector unless the product direction changes away from BYO-key.

**Separately — managed billing is agent-only:** The Replit-managed-billing
`externalApi__elevenlabs` (external_apis skill) works inside the `code_execution` sandbox,
NOT in the deployed server runtime. Do not architect runtime ElevenLabs calls around it.
Instant Voice Cloning (`/v1/voices/add`) and most features require a PAID ElevenLabs plan;
the API returns a clear plan-restriction error you can surface to the user.
