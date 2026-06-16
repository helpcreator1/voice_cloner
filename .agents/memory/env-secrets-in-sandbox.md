---
name: Secrets not visible in code_execution sandbox
description: The JS code_execution notebook does not expose project env secrets; use bash/curl for calls that need them.
---

# Secrets are not exposed in the code_execution sandbox

The `code_execution` JavaScript notebook does **not** expose project environment secrets (e.g. `process.env.ELEVENLABS_API_KEY` is undefined there).

**How to apply:** for any ad-hoc call that needs a secret (curling ElevenLabs, etc.), run it from the **bash tool** where the secret is present in the shell env (`$ELEVENLABS_API_KEY`), not from `code_execution`. Use the dedicated connector/credential helpers when working with integrations instead of reaching for env vars.
