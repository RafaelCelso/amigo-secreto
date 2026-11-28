import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { participants } from "@/db/schema";

/** The user's most recent card, so a new event starts with what they filled in last time. */
export async function lastCardOf(userId: string) {
  const [last] = await db
    .select()
    .from(participants)
    .where(eq(participants.userId, userId))
    .orderBy(desc(participants.createdAt))
    .limit(1);
  return last;
}

export function copyCard(p: Awaited<ReturnType<typeof lastCardOf>> | undefined) {
  if (!p) return {};
  const { nickname, avatar, cardTitle, clothingSize, shoeSize, wish, wishImage, wishLink, priceRange, funFact, notes, wishItems } = p;
  return { nickname, avatar, cardTitle, clothingSize, shoeSize, wish, wishImage, wishLink, priceRange, funFact, notes, wishItems };
}

/**
 * Adds the user to the event as a participant named after their account (idempotent: the
 * unique (event_id, user_id) index makes a second call a no-op).
 */
export async function addUserAsParticipant(eventId: string, u: { id: string; name: string; email: string }) {
  const prev = await lastCardOf(u.id);
  await db
    .insert(participants)
    .values({ ...copyCard(prev), eventId, displayName: u.name || u.email.split("@")[0], userId: u.id })
    .onConflictDoNothing();
}
