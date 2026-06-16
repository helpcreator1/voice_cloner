---
name: ElevenLabs runtime credentials
description: How a deployed app authenticates to ElevenLabs (and why the managed-billing external API is not usable at runtime)
---

# ElevenLabs runtime credentials

A deployed/running app's server can only call ElevenLabs with either (a) a user-provided
`ELEVENLABS_API_KEY` secret, or (b) a connected ElevenLabs connector/integration.

**Why:** The Replit-managed-billing `externalApi__elevenlabs` (external_apis skill) is
agent-side only — it works inside the `code_execution` sandbox, NOT in the deployed
server runtime. Do not architect runtime ElevenLabs calls around it.

**How to apply:** When the user wants a voice/audio feature powered by ElevenLabs at
app runtime, get them to either connect the integration or paste an API key (store via
the environment-secrets skill's `requestEnvVar`, never `setEnvVars` for secrets, never
echo a key pasted in chat). Instant Voice Cloning (`/v1/voices/add`) and many features
require a PAID ElevenLabs plan — tell the user up front. The API returns a clear
plan-restriction error you can surface to the user.
