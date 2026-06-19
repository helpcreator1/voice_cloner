import { openAsBlob } from "node:fs";
import { getElevenLabsApiKey } from "./settings";

const BASE_URL = "https://api.elevenlabs.io/v1";

export class ElevenLabsError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ElevenLabsError";
    this.status = status;
  }
}

// The key is read from the settings store (entered on the Settings page), not
// from the environment — see lib/settings.ts. Fetched per call so a key saved
// at runtime takes effect immediately without a restart.
async function getApiKey(): Promise<string> {
  const key = await getElevenLabsApiKey();
  if (!key) {
    throw new ElevenLabsError(
      503,
      "ElevenLabs API key is not configured. Add your key on the Settings page to enable voice cloning and speech generation.",
    );
  }
  return key;
}

interface ClonedVoice {
  voiceId: string;
  previewUrl: string | null;
}

export async function cloneVoice(params: {
  name: string;
  description?: string;
  audio: Buffer;
  mimeType: string;
}): Promise<ClonedVoice> {
  const form = new FormData();
  form.append("name", params.name);
  if (params.description) {
    form.append("description", params.description);
  }
  const ext = mimeToExt(params.mimeType);
  const blob = new Blob([new Uint8Array(params.audio)], {
    type: params.mimeType,
  });
  form.append("files", blob, `sample.${ext}`);

  const apiKey = await getApiKey();
  const res = await fetch(`${BASE_URL}/voices/add`, {
    method: "POST",
    headers: { "xi-api-key": apiKey },
    body: form,
  });

  if (!res.ok) {
    throw new ElevenLabsError(res.status, await readError(res));
  }

  const data = (await res.json()) as { voice_id: string };
  const voiceId = data.voice_id;

  let previewUrl: string | null = null;
  try {
    const detail = await fetch(`${BASE_URL}/voices/${voiceId}`, {
      headers: { "xi-api-key": apiKey },
    });
    if (detail.ok) {
      const detailData = (await detail.json()) as { preview_url?: string };
      previewUrl = detailData.preview_url ?? null;
    }
  } catch {
    previewUrl = null;
  }

  return { voiceId, previewUrl };
}

export async function textToSpeech(params: {
  voiceId: string;
  text: string;
}): Promise<Buffer> {
  const apiKey = await getApiKey();
  const res = await fetch(
    `${BASE_URL}/text-to-speech/${params.voiceId}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        // eleven_v3 supports 70+ languages (incl. Urdu & Pashto, which
        // eleven_multilingual_v2 does NOT) and auto-detects the language from
        // the text. Per-request text is capped at 5000 chars by this model.
        text: params.text,
        model_id: "eleven_v3",
      }),
    },
  );

  if (!res.ok) {
    throw new ElevenLabsError(res.status, await readError(res));
  }

  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function deleteVoice(voiceId: string): Promise<void> {
  const apiKey = await getApiKey();
  const res = await fetch(`${BASE_URL}/voices/${voiceId}`, {
    method: "DELETE",
    headers: { "xi-api-key": apiKey },
  });
  if (!res.ok && res.status !== 404) {
    throw new ElevenLabsError(res.status, await readError(res));
  }
}

function mimeToExt(mime: string): string {
  const map: Record<string, string> = {
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "audio/mp4": "m4a",
    "audio/x-m4a": "m4a",
    "audio/flac": "flac",
  };
  return map[mime.toLowerCase()] ?? "mp3";
}

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as {
      detail?: { message?: string } | string;
    };
    if (typeof body.detail === "string") {
      return body.detail;
    }
    if (body.detail?.message) {
      return body.detail.message;
    }
    return JSON.stringify(body);
  } catch {
    return res.statusText;
  }
}

// ---------------------------------------------------------------------------
// Professional Voice Cloning (PVC) — handles long samples (up to hours of
// audio) for high-accuracy clones. Training is asynchronous (can take hours).
// On this account PVC requires no voice verification.
// ---------------------------------------------------------------------------

/** Create an empty PVC voice. Returns the provider voice id. */
export async function createProfessionalVoice(params: {
  name: string;
  language?: string;
}): Promise<string> {
  const apiKey = await getApiKey();
  const res = await fetch(`${BASE_URL}/voices/pvc`, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ name: params.name, language: params.language ?? "en" }),
  });
  if (!res.ok) {
    throw new ElevenLabsError(res.status, await readError(res));
  }
  const data = (await res.json()) as { voice_id: string };
  return data.voice_id;
}

/** Upload a single audio sample (must be >= 30s) to a PVC voice. Streams from disk. */
export async function uploadProfessionalSample(params: {
  voiceId: string;
  filePath: string;
  mimeType: string;
}): Promise<void> {
  const ext = mimeToExt(params.mimeType);
  const blob = await openAsBlob(params.filePath, { type: params.mimeType });
  const form = new FormData();
  form.append("files", blob, `sample.${ext}`);

  const apiKey = await getApiKey();
  const res = await fetch(`${BASE_URL}/voices/pvc/${params.voiceId}/samples`, {
    method: "POST",
    headers: { "xi-api-key": apiKey },
    body: form,
  });
  if (!res.ok) {
    throw new ElevenLabsError(res.status, await readError(res));
  }
}

/** Kick off asynchronous fine-tuning for a PVC voice. */
export async function trainProfessionalVoice(voiceId: string): Promise<void> {
  const apiKey = await getApiKey();
  const res = await fetch(`${BASE_URL}/voices/pvc/${voiceId}/train`, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    throw new ElevenLabsError(res.status, await readError(res));
  }
}

export type TrainingStatus = "training" | "ready" | "failed";

// ElevenLabs reports the terminal success of fine-tuning for a model as the
// exact state "fine_tuned". Match it precisely — a broad regex risks treating
// in-progress states like "ready_for_training" as done.
const READY_STATES = new Set(["fine_tuned"]);
const FAILED_STATE_RE = /fail|error|cancel/i;

/**
 * Query the live fine-tuning state of a (professional) voice. The model key
 * that gets fine-tuned depends on the voice's language (e.g. an Urdu PVC may
 * fine-tune a different model than eleven_multilingual_v2), so we treat the
 * voice as ready as soon as ANY model state reaches the terminal "fine_tuned"
 * label rather than keying off one specific model.
 */
export async function getVoiceTrainingState(voiceId: string): Promise<{
  status: TrainingStatus;
  previewUrl: string | null;
  needsTrainKick: boolean;
}> {
  const apiKey = await getApiKey();
  const res = await fetch(`${BASE_URL}/voices/${voiceId}`, {
    headers: { "xi-api-key": apiKey },
  });
  if (!res.ok) {
    throw new ElevenLabsError(res.status, await readError(res));
  }
  const data = (await res.json()) as {
    preview_url?: string | null;
    fine_tuning?: {
      state?: Record<string, string>;
      is_allowed_to_fine_tune?: boolean;
    };
  };

  const states = data.fine_tuning?.state ?? {};
  const allValues = Object.values(states).filter(
    (s): s is string => typeof s === "string",
  );

  let status: TrainingStatus = "training";
  if (allValues.some((s) => READY_STATES.has(s))) {
    status = "ready";
  } else if (allValues.some((s) => FAILED_STATE_RE.test(s))) {
    status = "failed";
  }

  // ElevenLabs must first PROCESS an uploaded PVC sample (transcribe + slice it
  // into a dataset) before fine-tuning can begin. While it processes,
  // is_allowed_to_fine_tune is false and every model state is "not_started".
  // Calling /train during this window (as the create flow does right after
  // upload) is a no-op. Once processing completes the flag flips true; if no
  // model has started training yet we must (re-)issue /train. Surfacing this
  // lets the GET /voices sync kick training off, making the async flow
  // self-healing no matter when the dataset becomes ready.
  const isAllowed = data.fine_tuning?.is_allowed_to_fine_tune === true;
  const anyStarted = allValues.some((s) => s !== "not_started");
  const needsTrainKick = status === "training" && isAllowed && !anyStarted;

  return { status, previewUrl: data.preview_url ?? null, needsTrainKick };
}
