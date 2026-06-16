import type { Voice } from "@workspace/api-client-react";

export interface UploadProgress {
  loaded: number;
  total: number;
}

/**
 * Uploads a long audio file for Professional Voice Cloning. Sends the raw file
 * as the request body (so 100MB+ uploads stream without base64 inflation) and
 * passes metadata as query params. Uses XMLHttpRequest for upload progress,
 * which the fetch API cannot report.
 */
export function uploadProfessionalVoice(params: {
  file: File;
  name: string;
  description?: string;
  language?: string;
  onProgress?: (p: UploadProgress) => void;
}): Promise<Voice> {
  const { file, name, description, language, onProgress } = params;

  const qs = new URLSearchParams({ name });
  if (description) qs.set("description", description);
  if (language) qs.set("language", language);
  const url = `/api/voices/professional?${qs.toString()}`;

  return new Promise<Voice>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader(
      "Content-Type",
      file.type || "application/octet-stream",
    );
    xhr.responseType = "json";

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress({ loaded: e.loaded, total: e.total });
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.response as Voice);
      } else {
        const body = xhr.response as { error?: string } | null;
        const msg =
          (body && typeof body.error === "string" && body.error) ||
          `Upload failed (${xhr.status})`;
        reject(new Error(msg));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.onabort = () => reject(new Error("Upload cancelled"));

    xhr.send(file);
  });
}
