import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Generic key-value store for runtime configuration entered by the operator
// (e.g. the ElevenLabs API key set on the Settings page). Keeping it generic
// lets the template store keys for other providers later without a migration.
export const settingsTable = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type Setting = typeof settingsTable.$inferSelect;
