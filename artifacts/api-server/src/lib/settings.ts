import { eq } from "drizzle-orm";
import { db, settingsTable } from "@workspace/db";

// Setting keys. The template only ships the ElevenLabs key, but the store is
// generic so additional provider keys can be added without a schema change.
export const ELEVENLABS_API_KEY = "elevenlabs_api_key";

/** Read a setting value, or null when unset/blank. */
export async function getSetting(key: string): Promise<string | null> {
  const [row] = await db
    .select({ value: settingsTable.value })
    .from(settingsTable)
    .where(eq(settingsTable.key, key));
  const value = row?.value?.trim();
  return value ? value : null;
}

/** Insert or update a setting value. */
export async function setSetting(key: string, value: string): Promise<void> {
  await db
    .insert(settingsTable)
    .values({ key, value })
    .onConflictDoUpdate({
      target: settingsTable.key,
      set: { value, updatedAt: new Date() },
    });
}

/** Remove a setting entirely. */
export async function clearSetting(key: string): Promise<void> {
  await db.delete(settingsTable).where(eq(settingsTable.key, key));
}

/**
 * Resolve the ElevenLabs API key from the settings store. This is intentionally
 * the ONLY source — the template has no environment-variable fallback so that a
 * fresh clone requires the operator to enter their own key on the Settings page.
 */
export function getElevenLabsApiKey(): Promise<string | null> {
  return getSetting(ELEVENLABS_API_KEY);
}
