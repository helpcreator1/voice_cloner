/**
 * Extract a human-friendly message from a failed API call. The backend returns
 * errors as `{ error: string }`; the generated client surfaces that on the
 * thrown error's `data` field. Falls back to the error message, then a default.
 */
export function apiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object") {
    const data = (err as { data?: unknown }).data;
    if (data && typeof data === "object") {
      const e = (data as { error?: unknown }).error;
      if (typeof e === "string" && e.trim()) return e;
    }
    const message = (err as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return fallback;
}
