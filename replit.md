# HelpCreator — Voice Cloner

Clone a voice with ElevenLabs two ways — Instant (a short sample, ready in seconds) or Professional (a long sample up to ~500MB for studio-grade accuracy, trained asynchronously) — then type any text and hear it spoken back in that cloned voice.

This is an open-source, **bring-your-own-key** template: there is no API key baked in. Whoever runs it enters their own ElevenLabs API key on the in-app **Settings** page, and cloning + speech generation start working immediately.

## Quick start (for someone who just cloned this repo)

1. Provide a Postgres connection string as `DATABASE_URL`.
2. Push the schema: `pnpm --filter @workspace/db run push`.
3. Run the API server: `pnpm --filter @workspace/api-server run dev`.
4. Open the app, go to **Settings**, and paste your ElevenLabs API key (get one at elevenlabs.io → Settings → API Keys). Instant cloning requires a **paid** ElevenLabs plan.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string. **No ElevenLabs key in env** — it is entered at runtime via Settings.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- API contract (source of truth): `lib/api-spec/openapi.yaml` → run codegen to regenerate hooks + Zod schemas
- DB schema: `lib/db/src/schema/` (`voices.ts`, `generations.ts`, `settings.ts`)
- Backend routes: `artifacts/api-server/src/routes/` (`voices.ts`, `generations.ts`, `summary.ts`, `settings.ts`)
- Settings/key store: `artifacts/api-server/src/lib/settings.ts` (key-value store helpers + `getElevenLabsApiKey`)
- ElevenLabs client: `artifacts/api-server/src/lib/elevenlabs.ts`
- Rate limiter: `artifacts/api-server/src/middlewares/rateLimit.ts`
- Frontend (HelpCreator UI): `artifacts/voice-clone-guide/src/` (Studio, Library, Settings pages). Slug is `voice-clone-guide` (legacy name) but the product is "HelpCreator".

## Architecture decisions

- **Bring-your-own-key.** The ElevenLabs API key lives in a generic key-value `settings` table in Postgres (`settings.ts` lib + `routes/settings.ts`). It is the ONLY source of the key — there is intentionally **no environment-variable fallback** — so a fresh clone starts unconfigured and forces the operator to enter their own key. `getApiKey()` in `elevenlabs.ts` is async and reads the DB per call (a key saved at runtime takes effect with no restart); when unset it throws a 503 whose message tells the user to add a key on the Settings page. The key is never returned to the browser — `GET /api/settings` only reports `{ elevenLabsConfigured: boolean }`.
- ElevenLabs powers cloning and TTS. Instant cloning uses `/v1/voices/add`; Professional Voice Cloning (PVC) uses `/v1/voices/pvc` → `/v1/voices/pvc/{id}/samples` (each sample ≥30s) → `/v1/voices/pvc/{id}/train`, then polls `GET /v1/voices/{id}` and treats the voice as ready once ANY `fine_tuning.state` model reaches `"fine_tuned"` (the fine-tuned model key varies by language). TTS uses `/v1/text-to-speech` with `model_id: eleven_v3` — 70+ languages incl. Urdu & Pashto, which `eleven_multilingual_v2` does NOT cover; v3 caps text at 5000 chars/request (enforced by the `GenerationInput` schema). Requires a PAID ElevenLabs plan.
- Voices carry a `type` (`instant`|`professional`) and `status` (`ready`|`training`|`failed`). Instant voices are `ready` immediately; professional voices start `training` and flip to `ready` lazily — `GET /api/voices` live-syncs any training voice from ElevenLabs. Generating speech with a non-ready voice returns 409.
- Instant samples are sent to the API as base64 JSON. Professional samples (up to ~500MB) stream as a raw `application/octet-stream` body straight to a temp file (no base64 inflation, manual backpressure, 500MB cap) and upload to ElevenLabs via `fs.openAsBlob`. Generated audio is stored as Postgres `bytea` and served via `GET /api/audio/:id`.
- Generations keep a `voiceName` snapshot and use `ON DELETE SET NULL` so deleting a voice doesn't delete its past generations.
- Costly endpoints (clone, generate) are protected by a simple in-memory per-IP rate limiter. There is NO user auth — `/api/audio/:id` and all endpoints are public.

## Product

Three pages:
- **Studio** — clone a voice in step 1 (Instant or Professional via a mode toggle, with a Sample Language selector on Professional so the clone's accent matches the recording), then generate speech in step 2 in any language v3 supports. Shows a "configure your API key" banner linking to Settings whenever no key is set.
- **Library** — manage cloned voices and past generations with playback/download/delete; voices show a status badge and the list polls while any voice is training.
- **Settings** — enter / replace / remove your ElevenLabs API key. Shows whether a key is currently configured.

## Gotchas

- Instant Voice Cloning fails without a paid ElevenLabs plan — the API surfaces a clear upgrade message.
- When no key is configured, clone/generate return 503 with a "add your key on the Settings page" message. Note the not-configured message contains the words "voice cloning", so the error-mapping helpers in `routes/voices.ts` short-circuit on `status === 503` BEFORE the plan/keyword checks, or it would be mis-rewritten as a paid-plan error.
- JSON body limit raised to 25mb in `app.ts` to accommodate base64 audio samples (instant path). Professional uploads bypass the JSON parser (octet-stream) so the 25mb limit does not apply to them.
- Professional Voice Cloning training is asynchronous and can take hours; the voice stays `training` until ElevenLabs reports `fine_tuned`. `/train` is a no-op until ElevenLabs finishes PROCESSING the uploaded sample (transcribe + slice): while processing, `is_allowed_to_fine_tune` is false and `fine_tuning.state` values are `not_started`. The create flow calls `create → upload → train` in one request, so that first `/train` can fire too early — `GET /voices` is self-healing and re-issues `/train` (idempotent) once the dataset is ready. (PVC processing reliability varies by ElevenLabs account; Instant cloning is the most reliable path.)
- TTS uses `eleven_v3` specifically so less-common languages (Urdu, Pashto, etc.) work — `eleven_multilingual_v2` lacks them and would silently mispronounce. v3 limits each generation to 5000 characters; longer text returns a 400.
- A Professional clone's selected Sample Language must match the language actually spoken in the uploaded recording — ElevenLabs rejects a mismatch with a 400 ("language ... does not match"). The selector defaults to English; `eleven_v3` generation can still target any supported language afterward. (Aside: spoken Urdu is frequently detected by ElevenLabs as Hindi — if an `ur` clone is rejected for a language mismatch, try Hindi.)
- No user auth: if deployed publicly, anyone can spend the configured ElevenLabs quota AND anyone can overwrite or delete the stored key via the unauthenticated `PUT`/`DELETE /api/settings` endpoints. Costly endpoints are rate-limited per IP (instant 5/min, professional 2/min), but each professional clone also consumes a PVC training slot — rate limiting mitigates but does not eliminate this risk. Before any public deployment, put the app (at minimum `/api/settings`) behind operator-only auth.

## User preferences

- Wants a real, working product over tutorials/walkthroughs. Keep things simple and functional.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
