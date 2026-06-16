import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const voicesTable = pgTable("voices", {
  id: serial("id").primaryKey(),
  voiceId: text("voice_id").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  previewUrl: text("preview_url"),
  type: text("type").notNull().default("instant"),
  status: text("status").notNull().default("ready"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertVoiceSchema = createInsertSchema(voicesTable).omit({
  id: true,
  createdAt: true,
});
export type InsertVoice = z.infer<typeof insertVoiceSchema>;
export type Voice = typeof voicesTable.$inferSelect;
