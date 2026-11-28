/** Client-side: shrinks a picked/fetched photo to `size` px (longest side) as a webp (or jpeg) data URL. */
export async function resizeImage(file: Blob, size = 320): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const webp = canvas.toDataURL("image/webp", 0.82);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.82);
}

/** Size used for gift photos (shown full screen to the giver). */
export const WISH_IMAGE_SIZE = 800;
