import { Router, type IRouter } from "express";
import { count, sum, max } from "drizzle-orm";
import { db, voicesTable, generationsTable } from "@workspace/db";
import { GetSummaryResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/summary", async (_req, res): Promise<void> => {
  const [[voiceRow], [genRow]] = await Promise.all([
    db.select({ value: count() }).from(voicesTable),
    db
      .select({
        value: count(),
        totalCharacters: sum(generationsTable.charCount),
        lastGeneratedAt: max(generationsTable.createdAt),
      })
      .from(generationsTable),
  ]);

  res.json(
    GetSummaryResponse.parse({
      voiceCount: voiceRow?.value ?? 0,
      generationCount: genRow?.value ?? 0,
      totalCharacters: Number(genRow?.totalCharacters ?? 0),
      lastGeneratedAt: genRow?.lastGeneratedAt
        ? new Date(genRow.lastGeneratedAt).toISOString()
        : null,
    }),
  );
});

export default router;
