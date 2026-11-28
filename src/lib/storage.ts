import "server-only";
import { AwsClient } from "aws4fetch";

/**
 * Image storage on Cloudflare R2 (S3-compatible API).
 * Objects are private; the app serves them through /api/imagens/<key> to signed-in users only.
 * The database stores that app path (IMAGE_PREFIX + key), so pages just use it as an <img src>.
 */

export const IMAGE_PREFIX = "/api/imagens/";

const EXT: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };

let client: AwsClient | null = null;

function r2() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) {
    throw new Error("Armazenamento de imagens não configurado (variáveis R2_*).");
  }
  client ??= new AwsClient({
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });
  return { client, base: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}` };
}

const objectUrl = (base: string, key: string) => `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;

export type ImageFolder = "avatars" | "wishes";

/** Only keys we create: <folder>/<uuid>.<ext> (blocks path tricks through the image route). */
export const isValidKey = (key: string) =>
  /^(avatars|wishes)\/[0-9a-f-]{36}\.(webp|jpg|png)$/.test(key);

/** An app path to an image we stored in the given folder. */
export const isStoredImage = (stored: string, folder: ImageFolder) =>
  stored.startsWith(`${IMAGE_PREFIX}${folder}/`) && isValidKey(stored.slice(IMAGE_PREFIX.length));

/** Uploads an image data URL (data:image/...;base64,...) and returns the app path to store. */
export async function uploadDataUrl(dataUrl: string, folder: ImageFolder = "avatars"): Promise<string> {
  const m = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) throw new Error("Imagem inválida");
  const [, type, b64] = m;
  const key = `${folder}/${crypto.randomUUID()}.${EXT[type]}`;
  const { client, base } = r2();
  const res = await client.fetch(objectUrl(base, key), {
    method: "PUT",
    body: Buffer.from(b64, "base64"),
    headers: { "Content-Type": type, "Cache-Control": "private, max-age=31536000, immutable" },
  });
  if (!res.ok) throw new Error(`Falha ao enviar a imagem (${res.status})`);
  return IMAGE_PREFIX + key;
}

export async function getImage(key: string) {
  const { client, base } = r2();
  return client.fetch(objectUrl(base, key));
}

/** Deletes an image previously stored by uploadDataUrl (ignores data URLs and other values). */
export async function deleteImage(stored: string | null) {
  if (!stored?.startsWith(IMAGE_PREFIX)) return;
  const key = stored.slice(IMAGE_PREFIX.length);
  if (!isValidKey(key)) return;
  const { client, base } = r2();
  await client.fetch(objectUrl(base, key), { method: "DELETE" });
}
