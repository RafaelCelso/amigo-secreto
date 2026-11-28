import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Finds the product photo of a shop link (og:image and friends) and downloads it.
 * The server fetches URLs typed by users, so every hop is checked to point at a public
 * address (no localhost / private network / cloud metadata), with timeouts and size caps.
 */

const MAX_PAGE_BYTES = 2_000_000;
const MAX_IMAGE_BYTES = 6_000_000;
const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 8000;
// Many shops serve the full page (with og:image) only to browser-looking clients.
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

function privateV4(ip: string) {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function privateIp(ip: string) {
  if (isIP(ip) === 4) return privateV4(ip);
  const v6 = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped) return privateV4(mapped[1]);
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith("ff");
}

async function assertPublic(url: URL) {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Link inválido");
  if (url.port && url.port !== "80" && url.port !== "443") throw new Error("Link inválido");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error("Link inválido");
}

/** GET with redirects followed by hand (each hop re-checked) and a byte cap. */
async function safeGet(start: string, accept: string, maxBytes: number) {
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "User-Agent": UA, Accept: accept, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8" },
    });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      url = new URL(loc, url);
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    if (Number(res.headers.get("content-length") ?? 0) > maxBytes) throw new Error("Arquivo grande demais");
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        // a page cut short still usually has its <head>; an image cut short is useless
        if (accept.startsWith("image")) throw new Error("Imagem grande demais");
        break;
      }
      chunks.push(value);
    }
    return { url, type: res.headers.get("content-type") ?? "", body: Buffer.concat(chunks) };
  }
  throw new Error("Redirecionamentos demais");
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#x2F;/gi, "/")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

function attrs(tag: string) {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z_:.-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g))
    out[m[1].toLowerCase()] = decode(m[3] ?? m[4] ?? m[5] ?? "");
  return out;
}

/** Candidate image URLs from a product page, best first. */
export function findImageUrls(html: string, base: URL): string[] {
  const found: string[] = [];
  const metaKeys = ["og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src", "image"];
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => attrs(m[0]));
  for (const key of metaKeys)
    for (const a of metas)
      if ((a.property ?? a.name ?? a.itemprop)?.toLowerCase() === key && a.content) found.push(a.content);
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    if (a.rel?.toLowerCase() === "image_src" && a.href) found.push(a.href);
  }
  // Amazon main photo, then JSON-LD "image"
  const hires = /data-old-hires="([^"]+)"/.exec(html);
  if (hires) found.push(decode(hires[1]));
  for (const m of html.matchAll(/"image"\s*:\s*(?:\[\s*)?(?:\{[^}]*?"url"\s*:\s*)?"([^"]+)"/g)) found.push(m[1].replace(/\\\//g, "/"));

  const urls: string[] = [];
  for (const raw of found) {
    try {
      const u = new URL(raw.trim(), base);
      if ((u.protocol === "https:" || u.protocol === "http:") && !urls.includes(u.href)) urls.push(u.href);
    } catch {
      // ignore malformed candidates
    }
  }
  return urls;
}

/** Returns the product photo of `link` as a data URL (the client resizes it), or null if none. */
export async function productImageDataUrl(link: string): Promise<string | null> {
  const page = await safeGet(link, "text/html,application/xhtml+xml", MAX_PAGE_BYTES);
  let candidates: string[];
  if (page.type.startsWith("image/")) candidates = [page.url.href];
  else candidates = findImageUrls(page.body.toString("utf8"), page.url);
  for (const src of candidates.slice(0, 4)) {
    try {
      const img = await safeGet(src, "image/avif,image/webp,image/png,image/jpeg,image/*", MAX_IMAGE_BYTES);
      const type = img.type.split(";")[0].trim().toLowerCase();
      if (!type.startsWith("image/") || type === "image/svg+xml" || img.body.length < 500) continue;
      return `data:${type};base64,${img.body.toString("base64")}`;
    } catch {
      // try the next candidate
    }
  }
  return null;
}
