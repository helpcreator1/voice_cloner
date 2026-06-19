import { Router, type IRouter } from "express";
import { UpdateSettingsBody } from "@workspace/api-zod";
import {
  ELEVENLABS_API_KEY,
  getSetting,
  setSetting,
  clearSetting,
} from "../lib/settings";

const router: IRouter = Router();

// Report whether a key is configured — never return the key itself.
router.get("/settings", async (_req, res): Promise<void> => {
  const key = await getSetting(ELEVENLABS_API_KEY);
  res.json({ elevenLabsConfigured: key !== null });
});

router.put("/settings", async (req, res): Promise<void> => {
  const parsed = UpdateSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  await setSetting(ELEVENLABS_API_KEY, parsed.data.elevenLabsApiKey.trim());
  res.json({ elevenLabsConfigured: true });
});

router.delete("/settings", async (_req, res): Promise<void> => {
  await clearSetting(ELEVENLABS_API_KEY);
  res.sendStatus(204);
});

export default router;
