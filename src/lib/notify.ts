import "server-only";
import { and, eq, gt, isNotNull, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { events, participants, type Event } from "@/db/schema";
import { isRevealed } from "@/lib/events";
import { formatDateTime } from "@/lib/format";
import { daysUntil } from "@/lib/days";
import { sendPush, type PushPayload } from "@/lib/push";

/**
 * Who gets a participant's notifications: the person themself, or the guardian of a dependent.
 * One notification per user; when a user controls several cards, the link opens the first one.
 * Messages never say who drew whom.
 */
function recipients(
  people: { id: string; userId: string | null; guardianUserId: string | null }[],
  payload: (participantId: string) => PushPayload,
  except?: string,
) {
  const out = new Map<string, PushPayload>();
  for (const p of people) {
    const uid = p.userId ?? p.guardianUserId;
    if (!uid || uid === except || out.has(uid)) continue;
    out.set(uid, payload(p.id));
  }
  return [...out].map(([userId, payload]) => ({ userId, payload }));
}

const eventUrl = (eventId: string, participantId: string) => `/eventos/${eventId}?p=${participantId}`;

async function peopleOf(eventId: string) {
  return db
    .select({ id: participants.id, userId: participants.userId, guardianUserId: participants.guardianUserId })
    .from(participants)
    .where(eq(participants.eventId, eventId))
    .orderBy(participants.createdAt);
}

/** Organizer mode: the draw was made. */
export async function notifyDrawDone(event: Event, actorUserId: string) {
  const later = event.revealMode === "scheduled" && event.revealAt && !isRevealed(event);
  const body = later
    ? `O sorteio saiu! Sua carta será revelada em ${formatDateTime(event.revealAt!)}.`
    : "O sorteio saiu! Toque para descobrir quem você tirou. 🤫";
  await sendPush(
    recipients(
      await peopleOf(event.id),
      (pid) => ({ title: `🎲 ${event.name}`, body, url: eventUrl(event.id, pid), tag: `draw-${event.id}` }),
      actorUserId,
    ),
  );
}

/** Participants mode: the organizer released the face-down cards. */
export async function notifyCardsReleased(event: Event, actorUserId: string) {
  await sendPush(
    recipients(
      await peopleOf(event.id),
      (pid) => ({
        title: `🃏 ${event.name}`,
        body: "As cartas foram liberadas! Escolha a sua para descobrir quem você tirou.",
        url: eventUrl(event.id, pid),
        tag: `draw-${event.id}`,
      }),
      actorUserId,
    ),
  );
}

/** A new anonymous message for `toParticipantId` (never says who sent it). */
export async function notifyNewMessage(event: Pick<Event, "id" | "name">, toParticipantId: string, senderUserId: string) {
  const [p] = await db
    .select({ id: participants.id, userId: participants.userId, guardianUserId: participants.guardianUserId })
    .from(participants)
    .where(eq(participants.id, toParticipantId));
  if (!p) return;
  await sendPush(
    recipients(
      [p],
      (pid) => ({
        title: `💌 ${event.name}`,
        body: "Você recebeu um recado anônimo novo.",
        url: eventUrl(event.id, pid),
        tag: `msg-${event.id}-${pid}`,
      }),
      senderUserId,
    ),
  );
}

/** Days before the exchange when the "já comprou?" reminder goes out. */
export const REMINDER_DAYS = [3, 1];

const reminderText = (days: number) =>
  days === 1 ? "A troca é amanhã! Já comprou o presente? 🎁" : `Faltam ${days} dias para a troca. Já comprou o presente? 🎁`;

/**
 * Daily job: a few days before each exchange, reminds everyone who hasn't marked "já comprei".
 * Each reminder goes out once per event (events.lastReminderDays).
 */
export async function sendExchangeReminders(now = new Date()) {
  const list = await db.select().from(events).where(and(isNotNull(events.exchangeDate), isNotNull(events.drawnAt)));
  let sent = 0;
  for (const event of list) {
    const days = daysUntil(event.exchangeDate!, now);
    if (!REMINDER_DAYS.includes(days) || event.lastReminderDays === days || !isRevealed(event, now)) continue;
    // mark first, so a retry of the job can't remind twice
    const claimed = await db
      .update(events)
      .set({ lastReminderDays: days })
      .where(and(eq(events.id, event.id), or(isNull(events.lastReminderDays), gt(events.lastReminderDays, days))))
      .returning({ id: events.id });
    if (!claimed.length) continue;
    const pending = await db
      .select({ id: participants.id, userId: participants.userId, guardianUserId: participants.guardianUserId })
      .from(participants)
      .where(and(eq(participants.eventId, event.id), isNull(participants.giftBoughtAt)))
      .orderBy(participants.createdAt);
    const msgs = recipients(pending, (pid) => ({
      title: `⏰ ${event.name}`,
      body: reminderText(days),
      url: eventUrl(event.id, pid),
      tag: `reminder-${event.id}`,
    }));
    await sendPush(msgs);
    sent += msgs.length;
  }
  return { sent };
}
