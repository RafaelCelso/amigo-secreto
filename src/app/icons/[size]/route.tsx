import { renderBadge, renderIcon } from "@/lib/icon";

const SIZES = new Set([192, 512]);

export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: raw } = await params;
  if (raw === "badge") {
    const badge = renderBadge(96);
    badge.headers.set("Cache-Control", "public, max-age=604800, immutable");
    return badge;
  }
  const maskable = raw.endsWith("-maskable");
  const size = Number.parseInt(raw, 10);
  if (!SIZES.has(size)) return new Response("Not found", { status: 404 });
  const res = renderIcon(size, maskable);
  res.headers.set("Cache-Control", "public, max-age=604800, immutable");
  return res;
}
