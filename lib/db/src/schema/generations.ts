import {
  customType,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { voicesTable } from "./voices";

const bytea = customType<{ data: Buffer; default: false }>({
  dataType() {
    return "bytea";
  },
});

export const generationsTable = pgTable("generations", {
  id: serial("id").primaryKey(),
  voiceId: integer("voice_id").references(() => voicesTable.id, {
    onDelete: "set null",
  }),
  voiceName: text("voice_name").notNull(),
  text: text("text").notNull(),
  audio: bytea("audio").notNull(),
  mimeType: text("mime_type").notNull().default("audio/mpeg"),
  charCount: integer("char_count").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const insertGenerationSchema = createInsertSchema(generationsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertGeneration = z.infer<typeof insertGenerationSchema>;
export type Generation = typeof generationsTable.$inferSelect;
