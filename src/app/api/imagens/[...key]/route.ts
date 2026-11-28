import { getUser } from "@/lib/auth/server";
import { getImage, isValidKey } from "@/lib/storage";

/** Serves a stored image from R2. Only signed-in users can see the family's photos. */
export async function GET(_req: Request, ctx: RouteContext<"/api/imagens/[...key]">) {
  const { key: parts } = await ctx.params;
  const key = parts.join("/");
  if (!isValidKey(key)) return new Response("Not found", { status: 404 });
  if (!(await getUser())) return new Response("Unauthorized", { status: 401 });

  const res = await getImage(key);
  if (!res.ok) return new Response("Not found", { status: res.status === 404 ? 404 : 502 });
  return new Response(res.body, {
    headers: {
      "Content-Type": res.headers.get("Content-Type") ?? "image/webp",
      // keys are unique per upload, so a stored image never changes
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
