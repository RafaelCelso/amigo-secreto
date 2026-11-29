import { timingSafeEqual } from "node:crypto";
import { sendExchangeReminders } from "@/lib/notify";

/**
 * Daily (vercel.json, 12:00 UTC = 9h in Brasília): "faltam 3 dias / é amanhã, já comprou o presente?".
 * Vercel Cron sends `Authorization: Bearer $CRON_SECRET`; anything else is refused.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  if (!secret || got.length !== want.length || !timingSafeEqual(got, want)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await sendExchangeReminders();
  return Response.json(result);
}
