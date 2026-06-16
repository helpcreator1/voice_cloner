import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import { db, voicesTable, generationsTable } from "@workspace/db";
import {
  ListGenerationsResponse,
  ListGenerationsResponseItem,
  CreateGenerationBody,
  DeleteGenerationParams,
} from "@workspace/api-zod";
import { textToSpeech, ElevenLabsError } from "../lib/elevenlabs";
import { rateLimit } from "../middlewares/rateLimit";

const router: IRouter = Router();

const generateLimiter = rateLimit({ windowMs: 60_000, max: 10 });

type GenerationRow = Omit<typeof generationsTable.$inferSelect, "audio">;

function serialize(gen: GenerationRow) {
  return {
    id: gen.id,
    voiceId: gen.voiceId,
    voiceName: gen.voiceName,
    text: gen.text,
    audioUrl: `/api/audio/${gen.id}`,
    charCount: gen.charCount,
    createdAt: gen.createdAt.toISOString(),
  };
}

router.get("/generations", async (_req, res): Promise<void> => {
  const generations = await db
    .select({
      id: generationsTable.id,
      voiceId: generationsTable.voiceId,
      voiceName: generationsTable.voiceName,
      text: generationsTable.text,
      mimeType: generationsTable.mimeType,
      charCount: generationsTable.charCount,
      createdAt: generationsTable.createdAt,
    })
    .from(generationsTable)
    .orderBy(desc(generationsTable.createdAt));
  res.json(ListGenerationsResponse.parse(generations.map(serialize)));
});

router.post("/generations", generateLimiter, async (req, res): Promise<void> => {
  const parsed = CreateGenerationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { voiceId, text } = parsed.data;

  const [voice] = await db
    .select()
    .from(voicesTable)
    .where(eq(voicesTable.id, voiceId));

  if (!voice) {
    res.status(404).json({ error: "Voice not found" });
    return;
  }

  if (voice.status !== "ready") {
    const reason =
      voice.status === "failed"
        ? "This voice failed to train and can't be used."
        : "This voice is still training. Please wait until it's ready before generating speech.";
    res.status(409).json({ error: reason });
    return;
  }

  try {
    const audio = await textToSpeech({ voiceId: voice.voiceId, text });

    const [gen] = await db
      .insert(generationsTable)
      .values({
        voiceId: voice.id,
        voiceName: voice.name,
        text,
        audio,
        mimeType: "audio/mpeg",
        charCount: text.length,
      })
      .returning({
        id: generationsTable.id,
        voiceId: generationsTable.voiceId,
        voiceName: generationsTable.voiceName,
        text: generationsTable.text,
        mimeType: generationsTable.mimeType,
        charCount: generationsTable.charCount,
        createdAt: generationsTable.createdAt,
      });

    res.status(201).json(ListGenerationsResponseItem.parse(serialize(gen)));
  } catch (err) {
    if (err instanceof ElevenLabsError) {
      req.log.warn(
        { status: err.status, message: err.message },
        "TTS generation failed",
      );
      const status =
        err.status === 503 ? 503 : err.status === 401 || err.status >= 500 ? 502 : 400;
      res.status(status).json({ error: err.message });
      return;
    }
    throw err;
  }
});

router.get("/audio/:id", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const id = parseInt(raw, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: "Invalid id" });
    return;
  }

  const [gen] = await db
    .select({
      audio: generationsTable.audio,
      mimeType: generationsTable.mimeType,
    })
    .from(generationsTable)
    .where(eq(generationsTable.id, id));

  if (!gen) {
    res.status(404).json({ error: "Audio not found" });
    return;
  }

  res.setHeader("Content-Type", gen.mimeType);
  res.setHeader("Content-Length", gen.audio.length);
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.send(gen.audio);
});

router.delete("/generations/:id", async (req, res): Promise<void> => {
  const params = DeleteGenerationParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [gen] = await db
    .delete(generationsTable)
    .where(eq(generationsTable.id, params.data.id))
    .returning({ id: generationsTable.id });

  if (!gen) {
    res.status(404).json({ error: "Generation not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
