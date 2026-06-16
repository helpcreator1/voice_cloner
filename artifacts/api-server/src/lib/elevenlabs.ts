const BASE_URL = "https://api.elevenlabs.io/v1";

export class ElevenLabsError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ElevenLabsError";
    this.status = status;
  }
}

function getApiKey(): string {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) {
    throw new ElevenLabsError(
      503,
      "ElevenLabs API key is not configured on the server.",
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

  const res = await fetch(`${BASE_URL}/voices/add`, {
    method: "POST",
    headers: { "xi-api-key": getApiKey() },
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
      headers: { "xi-api-key": getApiKey() },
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
  const res = await fetch(
    `${BASE_URL}/text-to-speech/${params.voiceId}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": getApiKey(),
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text: params.text,
        model_id: "eleven_multilingual_v2",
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
  const res = await fetch(`${BASE_URL}/voices/${voiceId}`, {
    method: "DELETE",
    headers: { "xi-api-key": getApiKey() },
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
