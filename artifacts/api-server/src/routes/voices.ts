import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import { createWriteStream } from "node:fs";
import { unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { db, voicesTable } from "@workspace/db";
import {
  ListVoicesResponse,
  ListVoicesResponseItem,
  CreateVoiceBody,
  DeleteVoiceParams,
} from "@workspace/api-zod";
import {
  cloneVoice,
  createProfessionalVoice,
  uploadProfessionalSample,
  trainProfessionalVoice,
  getVoiceTrainingState,
  deleteVoice as deleteRemoteVoice,
  ElevenLabsError,
} from "../lib/elevenlabs";
import { rateLimit } from "../middlewares/rateLimit";

const router: IRouter = Router();

const cloneLimiter = rateLimit({ windowMs: 60_000, max: 5 });
// Professional cloning is far more expensive (large upload + training slot),
// so it gets a tighter limit.
const pvcLimiter = rateLimit({ windowMs: 60_000, max: 2 });

const MAX_PVC_BYTES = 500 * 1024 * 1024; // 500MB

function serialize(voice: typeof voicesTable.$inferSelect) {
  return {
    id: voice.id,
    voiceId: voice.voiceId,
    name: voice.name,
    description: voice.description,
    previewUrl: voice.previewUrl,
    type: voice.type,
    status: voice.status,
    createdAt: voice.createdAt.toISOString(),
  };
}

router.get("/voices", async (req, res): Promise<void> => {
  const voices = await db
    .select()
    .from(voicesTable)
    .orderBy(desc(voicesTable.createdAt));

  // Live-sync the readiness of professional voices that are still training.
  const training = voices.filter(
    (v) => v.type === "professional" && v.status === "training",
  );
  if (training.length > 0) {
    await Promise.all(
      training.map(async (v) => {
        try {
          const state = await getVoiceTrainingState(v.voiceId);
          if (state.needsTrainKick) {
            // The sample finished processing but fine-tuning never began — the
            // create flow's /train call fires before the dataset is ready and is
            // a no-op. Kick training off now (idempotent; ElevenLabs returns ok).
            await trainProfessionalVoice(v.voiceId).catch((err) =>
              req.log.warn(
                { voiceId: v.voiceId, err: String(err) },
                "Re-train kick failed",
              ),
            );
          }
          const nextPreview = state.previewUrl ?? v.previewUrl;
          if (state.status !== v.status || nextPreview !== v.previewUrl) {
            await db
              .update(voicesTable)
              .set({ status: state.status, previewUrl: nextPreview })
              .where(eq(voicesTable.id, v.id));
            v.status = state.status;
            v.previewUrl = nextPreview;
          }
        } catch (err) {
          req.log.warn(
            { voiceId: v.voiceId, err: String(err) },
            "Training status sync failed",
          );
        }
      }),
    );
  }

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
        type: "instant",
        status: "ready",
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

/**
 * Professional Voice Cloning from a long sample. The raw audio bytes are streamed
 * straight to a temp file (no in-memory buffering of the full ~100MB payload) and
 * metadata arrives via query params. Training is asynchronous — the voice is
 * returned in the "training" state and flips to "ready" via GET /voices sync.
 */
router.post(
  "/voices/professional",
  pvcLimiter,
  async (req, res): Promise<void> => {
    const name = typeof req.query.name === "string" ? req.query.name.trim() : "";
    const description =
      typeof req.query.description === "string" && req.query.description.trim()
        ? req.query.description.trim()
        : undefined;
    // ISO language code of the sample's speech (accent hint for the clone).
    // Accept only a well-formed 2-3 letter code; otherwise fall back to the
    // createProfessionalVoice default. ElevenLabs validates the actual value and
    // surfaces a 400 we already handle if the code is unsupported.
    const language =
      typeof req.query.language === "string" &&
      /^[a-z]{2,3}$/.test(req.query.language.trim().toLowerCase())
        ? req.query.language.trim().toLowerCase()
        : undefined;

    if (!name) {
      res.status(400).json({ error: "Voice name is required" });
      return;
    }

    const rawContentType =
      typeof req.headers["content-type"] === "string"
        ? req.headers["content-type"].split(";")[0].trim().toLowerCase()
        : "";
    const mimeType = rawContentType.startsWith("audio/")
      ? rawContentType
      : "audio/mpeg";

    const tmpPath = join(tmpdir(), `pvc-${randomUUID()}`);
    const writeStream = createWriteStream(tmpPath);
    let bytes = 0;
    let settled = false;
    let ended = false;

    try {
      await new Promise<void>((resolve, reject) => {
        // One-shot guard: the first terminal event wins; everything after is a
        // no-op so resolve/reject can't race (e.g. "close" firing after a
        // successful "finish", or an error after the size cap trips).
        const settle = (action: () => void) => {
          if (settled) return;
          settled = true;
          action();
        };

        req.on("data", (chunk: Buffer) => {
          if (settled) return;
          bytes += chunk.length;
          if (bytes > MAX_PVC_BYTES) {
            writeStream.destroy();
            settle(() =>
              reject(
                Object.assign(new Error("payload too large"), {
                  tooLarge: true,
                }),
              ),
            );
            return;
          }
          if (!writeStream.write(chunk)) {
            req.pause();
            writeStream.once("drain", () => {
              if (!settled) req.resume();
            });
          }
        });
        req.on("end", () => {
          ended = true;
          writeStream.end();
        });
        req.on("error", (err) => settle(() => reject(err)));
        // Premature disconnect: the connection closes before the body finished
        // streaming. Without this the promise (and handler) would hang and leak
        // the temp file until process exit.
        req.on("close", () => {
          if (!ended) {
            writeStream.destroy();
            settle(() =>
              reject(
                Object.assign(new Error("client disconnected"), {
                  aborted: true,
                }),
              ),
            );
          }
        });
        writeStream.on("finish", () => settle(() => resolve()));
        writeStream.on("error", (err) => settle(() => reject(err)));
      });
    } catch (err) {
      await unlink(tmpPath).catch(() => {});
      if (err && typeof err === "object" && "tooLarge" in err) {
        // Flush the 413 response first, then tear down the socket — destroying
        // the request before the response is sent would reset the connection
        // and the client would see a network error instead of the 413.
        res
          .status(413)
          .json({ error: "Audio sample is too large (max 500MB)." });
        res.on("finish", () => req.destroy());
        return;
      }
      if (err && typeof err === "object" && "aborted" in err) {
        req.log.warn("Professional upload aborted by client");
        return;
      }
      throw err;
    }

    if (bytes === 0) {
      await unlink(tmpPath).catch(() => {});
      res.status(400).json({ error: "Audio sample is empty" });
      return;
    }

    let remoteVoiceId: string | undefined;
    try {
      remoteVoiceId = await createProfessionalVoice({ name, language });
      await uploadProfessionalSample({
        voiceId: remoteVoiceId,
        filePath: tmpPath,
        mimeType,
      });
      await trainProfessionalVoice(remoteVoiceId);

      const [voice] = await db
        .insert(voicesTable)
        .values({
          voiceId: remoteVoiceId,
          name,
          description: description ?? null,
          previewUrl: null,
          type: "professional",
          status: "training",
        })
        .returning();

      res.status(201).json(ListVoicesResponseItem.parse(serialize(voice)));
    } catch (err) {
      // Compensating cleanup: don't leave an orphaned PVC voice consuming a slot.
      if (remoteVoiceId) {
        await deleteRemoteVoice(remoteVoiceId).catch(() => {});
      }
      if (err instanceof ElevenLabsError) {
        req.log.warn(
          { status: err.status, message: err.message },
          "Professional clone failed",
        );
        const status =
          err.status === 503
            ? 503
            : err.status === 401 || err.status >= 500
              ? 502
              : 400;
        res.status(status).json({ error: pvcErrorMessage(err) });
        return;
      }
      throw err;
    } finally {
      await unlink(tmpPath).catch(() => {});
    }
  },
);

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
  // 503 = key not configured. Surface the "add your key on Settings" message
  // verbatim (its text happens to contain "voice cloning", so it must be
  // handled before the plan-related checks below).
  if (err.status === 503) {
    return err.message;
  }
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

function pvcErrorMessage(err: ElevenLabsError): string {
  if (err.status === 503) {
    return err.message;
  }
  if (err.status === 401) {
    return "ElevenLabs rejected the API key. Check that it is valid.";
  }
  const m = err.message.toLowerCase();
  if (m.includes("too_short") || m.includes("at least 30 seconds")) {
    return "Each audio sample must be at least 30 seconds long. Please upload a longer recording.";
  }
  if (
    m.includes("professional voice") ||
    m.includes("can_use_professional") ||
    m.includes("can_not")
  ) {
    return "Professional Voice Cloning isn't available on this ElevenLabs plan.";
  }
  return err.message;
}

export default router;
