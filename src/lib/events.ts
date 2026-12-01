import "server-only";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { assignments, events, messages, participants, type Event, type Participant } from "@/db/schema";
import { decryptId } from "@/lib/crypto";
import type { WishItem } from "@/lib/wish";

export type CardData = Omit<CardRow, "wishItems"> & { wishItems: WishItem[] };

type CardRow = Pick<
  Participant,
  | "id"
  | "displayName"
  | "nickname"
  | "avatar"
  | "cardTitle"
  | "clothingSize"
  | "shoeSize"
  | "wish"
  | "wishImage"
  | "wishLink"
  | "priceRange"
  | "funFact"
  | "notes"
  | "wishItems"
>;

export const cardColumns = {
  id: participants.id,
  displayName: participants.displayName,
  nickname: participants.nickname,
  avatar: participants.avatar,
  cardTitle: participants.cardTitle,
  clothingSize: participants.clothingSize,
  shoeSize: participants.shoeSize,
  wish: participants.wish,
  wishImage: participants.wishImage,
  wishLink: participants.wishLink,
  priceRange: participants.priceRange,
  funFact: participants.funFact,
  notes: participants.notes,
  wishItems: participants.wishItems,
};

export type EventStatus = "draft" | "picking" | "drawn" | "finished" | "revealed";

type RevealFields = Pick<Event, "drawnAt" | "revealMode" | "revealAt">;

/** Whether the reveal time has come (independent of the draw being done). */
export function revealTimeReached(event: Pick<Event, "revealMode" | "revealAt">, now = new Date()) {
  if (event.revealMode === "immediate") return true;
  return !!event.revealAt && event.revealAt <= now;
}

/** Everyone has a pair and the reveal time has come. */
export function isRevealed(event: RevealFields, now = new Date()) {
  return !!event.drawnAt && revealTimeReached(event, now);
}

/** Participants/rules can't change once the draw is done or the card picking has started. */
export function isLocked(event: Pick<Event, "drawnAt" | "pickOpenedAt">) {
  return !!(event.drawnAt || event.pickOpenedAt);
}

/** Badge status. "revealed" only after the organizer started the live reveal; before that a done draw is "finished". */
export function eventStatus(event: RevealFields & Pick<Event, "pickOpenedAt" | "liveRevealStartedAt">): EventStatus {
  if (!event.drawnAt) return event.pickOpenedAt ? "picking" : "draft";
  if (event.liveRevealStartedAt) return "revealed";
  return isRevealed(event) ? "finished" : "drawn";
}

export function controls(p: Pick<Participant, "userId" | "guardianUserId">, userId: string) {
  return p.userId === userId || p.guardianUserId === userId;
}

const assignmentContext = (eventId: string, giverId: string) => `${eventId}:${giverId}`;

/** Loads an event with the participants the user controls. Returns null when the user has no access. */
export async function loadEventForUser(eventId: string, userId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return null;
  const [event] = await db.select().from(events).where(eq(events.id, eventId));
  if (!event) return null;
  const mine = await db
    .select()
    .from(participants)
    .where(
      and(
        eq(participants.eventId, eventId),
        or(eq(participants.userId, userId), eq(participants.guardianUserId, userId)),
      ),
    )
    .orderBy(asc(participants.createdAt));
  /** the person who created the event */
  const isMainOwner = event.ownerUserId === userId;
  /** organizer or co-organizer: can manage the event */
  const isOwner = isMainOwner || mine.some((m) => m.userId === userId && m.coOrganizer);
  if (!isOwner && mine.length === 0) return null;
  // The user's own participant first, then dependents.
  mine.sort((a, b) => Number(b.userId === userId) - Number(a.userId === userId));
  return { event, isOwner, isMainOwner, mine };
}

export async function listEventsForUser(userId: string) {
  const memberOf = await db
    .select({ eventId: participants.eventId, userId: participants.userId, coOrganizer: participants.coOrganizer })
    .from(participants)
    .where(or(eq(participants.userId, userId), eq(participants.guardianUserId, userId)));
  const ids = [...new Set(memberOf.map((m) => m.eventId))];
  const coOrganized = new Set(memberOf.filter((m) => m.userId === userId && m.coOrganizer).map((m) => m.eventId));
  const rows = await db
    .select()
    .from(events)
    .where(ids.length ? or(eq(events.ownerUserId, userId), inArray(events.id, ids)) : eq(events.ownerUserId, userId));
  return rows
    .map((e) => ({ ...e, role: e.ownerUserId === userId ? "owner" : coOrganized.has(e.id) ? "co" : null }) as const)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Names and photos of everyone in each event (for the avatar stacks on the home page). */
export async function peopleByEvent(eventIds: string[]) {
  const out = new Map<string, { id: string; displayName: string; avatar: string | null }[]>();
  if (!eventIds.length) return out;
  const rows = await db
    .select({ id: participants.id, eventId: participants.eventId, displayName: participants.displayName, avatar: participants.avatar })
    .from(participants)
    .where(inArray(participants.eventId, eventIds))
    .orderBy(asc(participants.createdAt));
  for (const { eventId, ...p } of rows) out.set(eventId, [...(out.get(eventId) ?? []), p]);
  return out;
}

/** Active = no exchange date yet, or the exchange was less than a day ago. */
export function splitActive<T extends Pick<Event, "exchangeDate">>(list: T[], now = new Date()) {
  const cutoff = now.getTime() - 86_400_000;
  const active = list.filter((e) => !e.exchangeDate || e.exchangeDate.getTime() >= cutoff);
  return { active, past: list.filter((e) => !active.includes(e)) };
}

/** The receiver id for a giver. Server-only; callers must check authorization first. */
export async function receiverOf(eventId: string, giverId: string): Promise<string | null> {
  const [row] = await db.select().from(assignments).where(eq(assignments.giverId, giverId));
  if (!row || row.eventId !== eventId) return null;
  return decryptId(row.receiverEnc, assignmentContext(eventId, giverId));
}

/** The giver id for a receiver (decrypts the event's pairs on the server; never exposed). */
export async function giverOf(eventId: string, receiverId: string): Promise<string | null> {
  const rows = await db.select().from(assignments).where(eq(assignments.eventId, eventId));
  for (const row of rows) {
    if (decryptId(row.receiverEnc, assignmentContext(eventId, row.giverId)) === receiverId) return row.giverId;
  }
  return null;
}

export async function allPairs(eventId: string) {
  const rows = await db.select().from(assignments).where(eq(assignments.eventId, eventId));
  return rows.map((r) => ({
    giverId: r.giverId,
    receiverId: decryptId(r.receiverEnc, assignmentContext(eventId, r.giverId)),
  }));
}

/** Unread anonymous messages per thread. */
export type Unread = { toReceiver: number; fromGiver: number };

/**
 * Messages the participant hasn't seen yet: replies from the person they drew, and messages from the
 * person who drew them. Compared at millisecond precision, the precision the read marks are stored with.
 */
export async function unreadCounts(
  eventId: string,
  p: Pick<Participant, "id" | "readToReceiverAt" | "readFromGiverAt">,
): Promise<Unread> {
  const count = (giverId: string, fromGiver: boolean, after: Date | null) =>
    db.$count(
      messages,
      and(
        eq(messages.eventId, eventId),
        eq(messages.giverId, giverId),
        eq(messages.fromGiver, fromGiver),
        after ? sql`date_trunc('milliseconds', ${messages.createdAt}) > ${after.toISOString()}` : undefined,
      ),
    );
  const giver = await giverOf(eventId, p.id);
  const [toReceiver, fromGiver] = await Promise.all([
    count(p.id, false, p.readToReceiverAt),
    giver ? count(giver, true, p.readFromGiverAt) : 0,
  ]);
  return { toReceiver, fromGiver };
}

export { assignmentContext };
