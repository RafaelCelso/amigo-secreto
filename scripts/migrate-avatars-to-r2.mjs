// One-off: moves card photos stored in the database (data URLs) to the Cloudflare R2 bucket.
// Each distinct image is uploaded once; every row using it then stores the app path /api/imagens/<key>.
// Safe to re-run: rows that no longer hold a data URL are skipped.
//
//   node --env-file=.env.local scripts/migrate-avatars-to-r2.mjs           (migrate)
//   node --env-file=.env.local scripts/migrate-avatars-to-r2.mjs --dry-run (just report)
import { randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";
import pg from "pg";

const dryRun = process.argv.includes("--dry-run");
const { DATABASE_URL, R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
if (!DATABASE_URL) throw new Error("DATABASE_URL missing");
if (!dryRun && !(R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET)) {
  throw new Error("R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET are required");
}

const EXT = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };
const r2 = dryRun
  ? null
  : new AwsClient({ accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
const base = `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}`;

const db = new pg.Client({ connectionString: DATABASE_URL.replace(/sslmode=(prefer|require|verify-ca)/, "sslmode=verify-full") });
await db.connect();
try {
  const { rows } = await db.query(
    `select avatar, count(*)::int as uses from participants where avatar like 'data:%' group by avatar`,
  );
  console.log(`${rows.length} distinct image(s) to migrate, used by ${rows.reduce((n, r) => n + r.uses, 0)} card(s).`);

  let done = 0;
  for (const { avatar, uses } of rows) {
    const m = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(avatar);
    if (!m) {
      console.warn(`  skipped an unsupported image (${avatar.slice(0, 30)}…)`);
      continue;
    }
    const [, type, b64] = m;
    const key = `avatars/${randomUUID()}.${EXT[type]}`;
    const bytes = Buffer.from(b64, "base64");
    if (dryRun) {
      console.log(`  would upload ${key} (${bytes.length} bytes, ${uses} card(s))`);
      continue;
    }
    const res = await r2.fetch(`${base}/${key}`, {
      method: "PUT",
      body: bytes,
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=31536000, immutable" },
    });
    if (!res.ok) throw new Error(`Upload failed for ${key}: ${res.status} ${await res.text()}`);
    // only rows still holding exactly this data URL (re-runs and concurrent edits stay correct)
    const upd = await db.query(`update participants set avatar = $1 where avatar = $2`, [`/api/imagens/${key}`, avatar]);
    console.log(`  uploaded ${key} (${bytes.length} bytes) → ${upd.rowCount} card(s) updated`);
    done++;
  }
  console.log(dryRun ? "Dry run: nothing changed." : `Done: ${done} image(s) moved to R2.`);
} finally {
  await db.end();
}
