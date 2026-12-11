/*
 * Listing photos live in the PRIVATE "listing-photos" bucket at "<user id>/<random id>.<ext>".
 * Browsers never get a storage URL: pages show them through /api/photos/<path>, which only
 * serves a photo to someone the database allows to see it (owner, staff, or anyone once the
 * listing is approved).
 */

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024; // what we accept from the camera, before compression
const MAX_EDGE = 1600; // long edge after compression: sharp enough to spot a torn page
const QUALITY = 0.82;

export function photoSrc(path: string) {
  return `/api/photos/${path}`;
}

/**
 * Shrinks a camera photo to ~200–400 KB before upload: faster on mobile data, cheaper to
 * store, and it strips EXIF (including GPS location) because the canvas re-encodes the pixels.
 */
export async function compressPhoto(file: File): Promise<{ blob: Blob; ext: "webp" | "jpg"; type: string }> {
  if (!file.type.startsWith("image/")) throw new Error("That file isn't a photo.");
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("That photo is over 12 MB.");

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This photo format isn't supported. Take it again as JPG.");
  }
  if (Math.min(bitmap.width, bitmap.height) < 400) {
    bitmap.close();
    throw new Error("Too small to check. Use a clearer, closer photo.");
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't process the photo.");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const encode = (type: string) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, QUALITY));
  const webp = await encode("image/webp");
  if (webp && webp.type === "image/webp") return { blob: webp, ext: "webp", type: "image/webp" };
  const jpg = await encode("image/jpeg"); // older Safari can't encode WebP
  if (!jpg) throw new Error("Couldn't process the photo.");
  return { blob: jpg, ext: "jpg", type: "image/jpeg" };
}
