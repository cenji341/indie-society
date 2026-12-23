import { extensionOf } from "@/lib/utils/storage";

export type DetectedImageMime = "image/jpeg" | "image/png" | "image/webp";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

/**
 * Detects an allowed image type from the actual file bytes (magic numbers),
 * never from the browser-provided Content-Type. SVG and other executable or
 * script-bearing formats are deliberately not detected/accepted.
 */
export function detectImageMime(bytes: Uint8Array): DetectedImageMime | null {
  if (bytes.length >= PNG_SIGNATURE.length && PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    return "image/png";
  }
  if (bytes.length >= JPEG_SIGNATURE.length && JPEG_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return "image/webp";
  }
  return null;
}

/** Expected MIME type for a stored image path extension (jpg/jpeg/png/webp). */
export function expectedImageMimeForPath(path: string): DetectedImageMime | null {
  switch (extensionOf(path)) {
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    default:
      return null;
  }
}

/** True when the file's real signature matches both an allowed type and its extension. */
export function imageBytesMatchPath(bytes: Uint8Array, path: string): boolean {
  const expected = expectedImageMimeForPath(path);
  if (!expected) return false;
  return detectImageMime(bytes) === expected;
}
