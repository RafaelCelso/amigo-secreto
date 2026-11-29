import "server-only";
import { inArray } from "drizzle-orm";
import webpush from "web-push";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";

/** What the service worker shows (see public/sw.js). */
export type PushPayload = {
  title: string;
  body: string;
  /** page opened when the notification is tapped */
  url: string;
  /** notifications with the same tag replace each other instead of piling up */
  tag?: string;
};

// VAPID "subject": a contact URL for the push services (the app itself, no personal e-mail).
const SUBJECT = process.env.VAPID_SUBJECT || "https://amigo-secreto-ebon-three.vercel.app";

let ready: boolean | null = null;
function setup() {
  if (ready !== null) return ready;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  ready = !!(pub && priv);
  if (ready) webpush.setVapidDetails(SUBJECT, pub!, priv!);
  else console.warn("[push] VAPID keys missing: notifications are off");
  return ready;
}

export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY ?? null;

/**
 * Sends one notification per user (to every device they turned notifications on).
 * Never throws: a failed push must not break the action that triggered it.
 * Subscriptions the push service says are gone (404/410) are removed.
 */
export async function sendPush(messages: { userId: string; payload: PushPayload }[]) {
  if (!messages.length || !setup()) return;
  try {
    const byUser = new Map(messages.map((m) => [m.userId, m.payload]));
    const subs = await db
      .select()
      .from(pushSubscriptions)
      .where(inArray(pushSubscriptions.userId, [...byUser.keys()]));
    const gone: string[] = [];
    await Promise.allSettled(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify(byUser.get(s.userId)),
            { TTL: 60 * 60 * 24, urgency: "normal" },
          );
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) gone.push(s.id);
          else console.warn("[push] send failed", status ?? (e as Error).message);
        }
      }),
    );
    if (gone.length) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, gone));
  } catch (e) {
    console.warn("[push] failed", (e as Error).message);
  }
}
