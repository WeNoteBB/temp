const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "audio/webm": "webm",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/ogg": "ogg"
};

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".webm": "audio/webm",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg"
};

export function extensionFor(contentType: string) {
  return EXT_BY_MIME[contentType] ?? "jpg";
}

export function contentTypeFor(key: string) {
  const index = key.lastIndexOf(".");
  const ext = index >= 0 ? key.slice(index).toLowerCase() : "";
  return MIME_BY_EXT[ext] ?? "image/jpeg";
}
