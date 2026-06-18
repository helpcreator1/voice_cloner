# Echo — Voice Cloner

Clone a voice via ElevenLabs two ways — Instant (a short sample, ready in seconds) or Professional (a long sample up to ~500MB for studio-grade accuracy, trained asynchronously) — then type any text and hear it spoken back in that cloned voice.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- API contract (source of truth): `lib/api-spec/openapi.yaml` → run codegen to regenerate hooks + Zod schemas
- DB schema: `lib/db/src/schema/` (`voices.ts`, `generations.ts`)
- Backend routes: `artifacts/api-server/src/routes/` (`voices.ts`, `generations.ts`, `summary.ts`)
- ElevenLabs client: `artifacts/api-server/src/lib/elevenlabs.ts`
- Rate limiter: `artifacts/api-server/src/middlewares/rateLimit.ts`
- Frontend (Echo UI): `artifacts/voice-clone-guide/src/` (Studio + Library pages). Slug is `voice-clone-guide` (legacy name) but the product is "Echo".

## Architecture decisions

- ElevenLabs powers cloning and TTS. Instant cloning uses `/v1/voices/add`; Professional Voice Cloning (PVC) uses `/v1/voices/pvc` → `/v1/voices/pvc/{id}/samples` (each sample ≥30s) → `/v1/voices/pvc/{id}/train`, then polls `GET /v1/voices/{id}` and treats the voice as ready once ANY `fine_tuning.state` model reaches `"fine_tuned"` (the fine-tuned model key varies by language). TTS uses `/v1/text-to-speech` with `model_id: eleven_v3` — 70+ languages incl. Urdu & Pashto, which `eleven_multilingual_v2` does NOT cover; v3 caps text at 5000 chars/request (enforced by the `GenerationInput` schema). Requires a PAID ElevenLabs plan. Key stored as `ELEVENLABS_API_KEY` secret.
- Voices carry a `type` (`instant`|`professional`) and `status` (`ready`|`training`|`failed`). Instant voices are `ready` immediately; professional voices start `training` and flip to `ready` lazily — `GET /api/voices` live-syncs any training voice from ElevenLabs. Generating speech with a non-ready voice returns 409.
- Instant samples are sent to the API as base64 JSON. Professional samples (up to ~500MB) stream as a raw `application/octet-stream` body straight to a temp file (no base64 inflation, manual backpressure, 500MB cap) and upload to ElevenLabs via `fs.openAsBlob`. Generated audio is stored as Postgres `bytea` and served via `GET /api/audio/:id`.
- Generations keep a `voiceName` snapshot and use `ON DELETE SET NULL` so deleting a voice doesn't delete its past generations.
- Costly endpoints (clone, generate) are protected by a simple in-memory per-IP rate limiter. There is NO user auth — `/api/audio/:id` and all endpoints are public.

## Product

Two pages: Studio (clone a voice in step 1 — Instant or Professional via a mode toggle, with a Sample Language selector on Professional so the clone's accent matches the recording — then generate speech in step 2, in any language v3 supports) and Library (manage cloned voices and past generations with playback/download/delete; voices show a status badge and the list polls while any voice is training).

## User preferences

- Wants a real, working product over tutorials/walkthroughs. Keep things simple and functional.

## Gotchas

- Instant Voice Cloning fails without a paid ElevenLabs plan — the API surfaces a clear upgrade message.
- JSON body limit raised to 25mb in `app.ts` to accommodate base64 audio samples (instant path). Professional uploads bypass the JSON parser (octet-stream) so the 25mb limit does not apply to them.
- OBSERVED LIMITATION (important): On this ElevenLabs account, Professional (PVC) clones never actually get processed — uploaded samples stay frozen at the pre-processing stage indefinitely (16–22h+: `samples[].transcription` never set, `is_allowed_to_fine_tune:false`, `dataset_duration_seconds:null`, all `fine_tuning.state` = `not_started`, no error). Confirmed it is NOT a plan limit (tier `scale_2024_08_10`, `can_use_professional_voice_cloning:true`, `professional_voice_limit:10`) and NOT a verification issue (`requires_verification:false`); splitting one big file into smaller clips did NOT help either. ElevenLabs' processing pipeline simply doesn't run for this account's PVC uploads. Instant cloning works reliably and is the recommended path until ElevenLabs support resolves PVC. The user's "mal" voice was converted from a stuck PVC clone to a working Instant clone.
- Professional Voice Cloning training is asynchronous and can take hours; the voice stays `training` until ElevenLabs reports `fine_tuned`. On this account PVC needs NO voice verification.
- PVC `/train` is a no-op until ElevenLabs finishes PROCESSING the uploaded sample (transcribe + slice). While processing, `is_allowed_to_fine_tune` is false, `dataset_duration_seconds` is null, and all `fine_tuning.state` values are `not_started`; a ~1h sample can take many minutes. The create flow calls `create → upload → train` in one request, so that first `/train` fires too early — `GET /voices` is self-healing and re-issues `/train` (idempotent) once the dataset is ready, so a voice can sit `training` a while before fine-tuning actually begins.
- Spoken Urdu is frequently detected by ElevenLabs as Hindi (`hi`). A genuine Urdu recording declared as `ur` can fail the sample-language check, while the same file declared as `hi` passes. If an `ur` Professional clone is rejected with the language-mismatch error, Hindi is the most likely working Sample Language.
- TTS uses `eleven_v3` specifically so less-common languages (Urdu, Pashto, etc.) work — `eleven_multilingual_v2` lacks them and would silently mispronounce. v3 limits each generation to 5000 characters; longer text returns a 400.
- A Professional clone's selected Sample Language must match the language actually spoken in the uploaded recording — ElevenLabs rejects a mismatch with a 400 ("language ... does not match"). The selector defaults to Urdu (`ur`) for this user; the backend forwards it as the PVC `language` and `eleven_v3` generation can still target any supported language afterward.
- No user auth: if deployed publicly, anyone can spend the owner's ElevenLabs quota. Costly endpoints are rate-limited per IP (instant 5/min, professional 2/min), but each professional clone also consumes a PVC training slot — rate limiting mitigates but does not eliminate this risk.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
