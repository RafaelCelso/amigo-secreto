import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { exclusions, participants, type Event } from "@/db/schema";
import type { Pair } from "@/lib/draw";
import { allPairs } from "@/lib/events";

/** Participants and blocked pairs of an event, including the "don't repeat last time" pairs. */
export async function drawRules(event: Pick<Event, "id" | "avoidEventId">) {
  const ps = await db
    .select({ id: participants.id, name: participants.displayName, userId: participants.userId })
    .from(participants)
    .where(eq(participants.eventId, event.id));
  const ex: Pair[] = await db
    .select({ giverId: exclusions.giverId, receiverId: exclusions.receiverId })
    .from(exclusions)
    .where(eq(exclusions.eventId, event.id));

  // Map last time's pairs to current participants by account or name.
  if (event.avoidEventId) {
    const prevPs = await db
      .select({ id: participants.id, name: participants.displayName, userId: participants.userId })
      .from(participants)
      .where(eq(participants.eventId, event.avoidEventId));
    const match = (prevId: string) => {
      const prev = prevPs.find((p) => p.id === prevId);
      if (!prev) return undefined;
      return (
        ps.find((p) => prev.userId && p.userId === prev.userId) ??
        ps.find((p) => p.name.trim().toLowerCase() === prev.name.trim().toLowerCase())
      )?.id;
    };
    for (const pair of await allPairs(event.avoidEventId)) {
      const g = match(pair.giverId);
      const r = match(pair.receiverId);
      if (g && r) ex.push({ giverId: g, receiverId: r });
    }
  }
  return { ps, ex };
}
