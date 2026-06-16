import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import { db, voicesTable, generationsTable } from "@workspace/db";
import {
  ListVoicesResponse,
  ListVoicesResponseItem,
  CreateVoiceBody,
  DeleteVoiceParams,
} from "@workspace/api-zod";
import {
  cloneVoice,
  deleteVoice as deleteRemoteVoice,
  ElevenLabsError,
} from "../lib/elevenlabs";
import { rateLimit } from "../middlewares/rateLimit";

const router: IRouter = Router();

const cloneLimiter = rateLimit({ windowMs: 60_000, max: 5 });

function serialize(voice: typeof voicesTable.$inferSelect) {
  return {
    id: voice.id,
    voiceId: voice.voiceId,
    name: voice.name,
    description: voice.description,
    previewUrl: voice.previewUrl,
    createdAt: voice.createdAt.toISOString(),
  };
}

router.get("/voices", async (_req, res): Promise<void> => {
  const voices = await db
    .select()
    .from(voicesTable)
    .orderBy(desc(voicesTable.createdAt));
  res.json(ListVoicesResponse.parse(voices.map(serialize)));
});

router.post("/voices", cloneLimiter, async (req, res): Promise<void> => {
  const parsed = CreateVoiceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { name, description, sampleAudioBase64, sampleMimeType } = parsed.data;

  let audio: Buffer;
  try {
    audio = Buffer.from(sampleAudioBase64, "base64");
  } catch {
    res.status(400).json({ error: "Invalid base64 audio sample" });
    return;
  }
  if (audio.length === 0) {
    res.status(400).json({ error: "Audio sample is empty" });
    return;
  }

  try {
    const cloned = await cloneVoice({
      name,
      description,
      audio,
      mimeType: sampleMimeType,
    });

    const [voice] = await db
      .insert(voicesTable)
      .values({
        voiceId: cloned.voiceId,
        name,
        description: description ?? null,
        previewUrl: cloned.previewUrl,
      })
      .returning();

    res.status(201).json(ListVoicesResponseItem.parse(serialize(voice)));
  } catch (err) {
    if (err instanceof ElevenLabsError) {
      req.log.warn({ status: err.status, message: err.message }, "Clone failed");
      const status =
        err.status === 503 ? 503 : err.status === 401 || err.status >= 500 ? 502 : 400;
      res.status(status).json({ error: cloneErrorMessage(err) });
      return;
    }
    throw err;
  }
});

router.delete("/voices/:voiceId", async (req, res): Promise<void> => {
  const params = DeleteVoiceParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [voice] = await db
    .select()
    .from(voicesTable)
    .where(eq(voicesTable.id, params.data.voiceId));

  if (!voice) {
    res.status(404).json({ error: "Voice not found" });
    return;
  }

  try {
    await deleteRemoteVoice(voice.voiceId);
  } catch (err) {
    if (err instanceof ElevenLabsError) {
      req.log.warn(
        { status: err.status, message: err.message },
        "Remote voice delete failed",
      );
    } else {
      throw err;
    }
  }

  await db.delete(voicesTable).where(eq(voicesTable.id, params.data.voiceId));
  res.sendStatus(204);
});

function cloneErrorMessage(err: ElevenLabsError): string {
  if (err.status === 401) {
    return "ElevenLabs rejected the API key. Check that it is valid.";
  }
  if (
    err.message.toLowerCase().includes("can_not_use_instant_voice_cloning") ||
    err.message.toLowerCase().includes("voice cloning")
  ) {
    return "Instant Voice Cloning requires a paid ElevenLabs plan. Upgrade your ElevenLabs account to clone voices.";
  }
  return err.message;
}

export default router;
