# Echo — Voice Cloner

Upload or record a short voice sample, clone it via ElevenLabs, then type any text and hear it spoken back in that cloned voice.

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

- ElevenLabs powers voice cloning (`/v1/voices/add`) and TTS (`/v1/text-to-speech`). Requires a PAID ElevenLabs plan for Instant Voice Cloning. Key stored as `ELEVENLABS_API_KEY` secret.
- Audio samples are sent to the API as base64 JSON (no file-upload/object-storage); generated audio is stored as Postgres `bytea` and served via `GET /api/audio/:id`.
- Generations keep a `voiceName` snapshot and use `ON DELETE SET NULL` so deleting a voice doesn't delete its past generations.
- Costly endpoints (clone, generate) are protected by a simple in-memory per-IP rate limiter. There is NO user auth — `/api/audio/:id` and all endpoints are public.

## Product

Two pages: Studio (clone a voice in step 1, generate speech in step 2) and Library (manage cloned voices and past generations with playback/download/delete).

## User preferences

- Wants a real, working product over tutorials/walkthroughs. Keep things simple and functional.

## Gotchas

- Instant Voice Cloning fails without a paid ElevenLabs plan — the API surfaces a clear upgrade message.
- JSON body limit raised to 25mb in `app.ts` to accommodate base64 audio samples.
- No user auth: if deployed publicly, anyone can spend the owner's ElevenLabs quota (rate limiting mitigates but does not eliminate this).

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
