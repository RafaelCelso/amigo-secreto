"use server";

import { and, asc, count, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { assignments, deletedInvites, events, exclusions, messages, participants, pushSubscriptions } from "@/db/schema";
import { getUser, type SessionUser } from "@/lib/auth/server";
import { copyCard, lastCardOf } from "@/lib/cards";
import { decryptId, encryptId, newInviteCode } from "@/lib/crypto";
import { checkFeasibility, describeFeasibility, draw, DrawError, pickReceiver, type Pair } from "@/lib/draw";
import { drawRules } from "@/lib/drawRules";
import { productImageDataUrl } from "@/lib/linkImage";
import { notifyCardsReleased, notifyDrawDone, notifyNewMessage } from "@/lib/notify";
import { deleteImage, isStoredImage, uploadDataUrl } from "@/lib/storage";
import { MAX_WISH_ITEMS, safeLink, toWishItems, type WishItem } from "@/lib/wish";
import { revealOrder } from "@/lib/revealOrder";
import { publicMessage, UserError } from "@/lib/errors";
import {
  allPairs,
  assignmentContext,
  cardColumns,
  controls,
  giverOf,
  isLocked,
  isRevealed,
  loadEventForUser,
  receiverOf,
  revealTimeReached,
  unreadCounts,
  type CardData,
  type Unread,
} from "@/lib/events";

export type ActionResult = { ok: true } | { ok: false; error: string };

const fail = (error: string): ActionResult => ({ ok: false, error });

async function user(): Promise<SessionUser> {
  const u = await getUser();
  if (!u) throw new UserError("Não autenticado");
  return u;
}

const clean = (v: FormDataEntryValue | string | null | undefined, max = 200) => {
  const s = (typeof v === "string" ? v : "").trim().slice(0, max);
  return s.length ? s : null;
};

const parseDrawMode = (v: FormDataEntryValue | null) => (v === "participants" ? "participants" : "organizer");

const parseDate = (v: string | null) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

async function ownerEvent(eventId: string) {
  const u = await user();
  const loaded = await loadEventForUser(eventId, u.id);
  if (!loaded || !loaded.isOwner) throw new UserError("Apenas o organizador pode fazer isso.");
  return { u, ...loaded };
}

/** Only the person who created the event (not co-organizers). */
async function mainOwnerEvent(eventId: string) {
  const res = await ownerEvent(eventId);
  if (!res.isMainOwner) throw new UserError("Apenas quem criou o evento pode fazer isso.");
  return res;
}

/* ----------------------------- Events ----------------------------- */

export async function createEvent(formData: FormData) {
  const u = await user();
  const name = clean(formData.get("name"), 80);
  if (!name) throw new UserError("Dê um nome ao evento");
  const revealMode = formData.get("revealMode") === "scheduled" ? "scheduled" : "immediate";
  const revealAt = revealMode === "scheduled" ? parseDate(clean(formData.get("revealAt"))) : null;

  let inviteCode = newInviteCode();
  for (let i = 0; i < 5; i++) {
    const [exists] = await db.select({ id: events.id }).from(events).where(eq(events.inviteCode, inviteCode));
    // codes of deleted events stay retired, so an old invite never lands in someone else's event
    const [retired] = await db
      .select({ code: deletedInvites.code })
      .from(deletedInvites)
      .where(eq(deletedInvites.code, inviteCode));
    if (!exists && !retired) break;
    inviteCode = newInviteCode();
  }
  const [event] = await db
    .insert(events)
    .values({
      name,
      ownerUserId: u.id,
      inviteCode,
      suggestedValue: clean(formData.get("suggestedValue"), 40),
      exchangeDate: parseDate(clean(formData.get("exchangeDate"))),
      revealMode,
      revealAt,
      drawMode: parseDrawMode(formData.get("drawMode")),
    })
    .returning();

  if (formData.get("joinMyself") === "on") {
    const prev = await lastCardOf(u.id);
    await db.insert(participants).values({
      ...copyCard(prev),
      eventId: event.id,
      displayName: clean(formData.get("myName"), 60) ?? (u.name || u.email.split("@")[0]),
      userId: u.id,
    });
  }
  redirect(`/eventos/${event.id}/config`);
}

export async function updateEventSettings(eventId: string, formData: FormData): Promise<ActionResult> {
  try {
    const { u, event } = await ownerEvent(eventId);
    const name = clean(formData.get("name"), 80);
    if (!name) return fail("Dê um nome ao evento");
    const revealMode = formData.get("revealMode") === "scheduled" ? "scheduled" : "immediate";
    const revealAt = revealMode === "scheduled" ? parseDate(clean(formData.get("revealAt"))) : null;
    if (revealMode === "scheduled" && !revealAt) return fail("Escolha a data e hora da revelação");
    const avoidEventId = clean(formData.get("avoidEventId"));
    if (avoidEventId) {
      const [prev] = await db.select().from(events).where(eq(events.id, avoidEventId));
      if (!prev || prev.ownerUserId !== u.id || prev.id === eventId) return fail("Evento anterior inválido");
    }
    const exchangeDate = parseDate(clean(formData.get("exchangeDate")));
    await db
      .update(events)
      .set({
        name,
        suggestedValue: clean(formData.get("suggestedValue"), 40),
        exchangeDate,
        // a new exchange date re-arms the "faltam N dias" reminders
        ...(exchangeDate?.getTime() !== event.exchangeDate?.getTime() && { lastReminderDays: null }),
        revealMode,
        revealAt,
        avoidEventId,
        // who draws can't change once the draw/picking started
        ...(isLocked(event) ? {} : { drawMode: parseDrawMode(formData.get("drawMode")) }),
      })
      .where(eq(events.id, eventId));
    revalidatePath(`/eventos/${eventId}`, "layout");
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

/**
 * Deletes the event for everyone: participants, cards, draw, rules and messages go with it (cascade),
 * and its invite code is retired so joining by it says the event was deleted.
 */
export async function deleteEvent(eventId: string) {
  const { event } = await mainOwnerEvent(eventId);
  await db.transaction(async (tx) => {
    await tx
      .insert(deletedInvites)
      .values({ code: event.inviteCode, eventName: event.name })
      .onConflictDoNothing();
    await tx.delete(participants).where(eq(participants.eventId, eventId));
    await tx.delete(events).where(eq(events.id, eventId));
  });
  revalidatePath("/");
  redirect("/");
}

/* -------------------------- Participants -------------------------- */

export async function addParticipant(
  eventId: string,
  input: { name: string; nickname?: string; guardian: "none" | "me" | string },
): Promise<ActionResult> {
  try {
    const { u, event } = await ownerEvent(eventId);
    if (isLocked(event)) return fail("Refaça o sorteio para alterar participantes.");
    const name = clean(input.name, 60);
    if (!name) return fail("Informe o nome");
    // Everyone with a phone joins by the invite code; only dependents (managed by someone) are added by hand.
    if (input.guardian === "none") return fail("Escolha quem vai cuidar da carta dessa pessoa");
    let guardianUserId: string;
    if (input.guardian === "me") guardianUserId = u.id;
    else {
      // Guardian must be a linked member of this event.
      const [g] = await db
        .select({ userId: participants.userId })
        .from(participants)
        .where(and(eq(participants.eventId, eventId), eq(participants.userId, input.guardian)));
      if (!g) return fail("Responsável inválido");
      guardianUserId = input.guardian;
    }
    await db.insert(participants).values({
      eventId,
      displayName: name,
      nickname: clean(input.nickname ?? null, 40),
      guardianUserId,
    });
    revalidatePath(`/eventos/${eventId}`, "layout");
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

export async function removeParticipant(eventId: string, participantId: string): Promise<ActionResult> {
  try {
    const { event } = await ownerEvent(eventId);
    if (isLocked(event)) return fail("Refaça o sorteio para alterar participantes.");
    await db
      .delete(participants)
      .where(and(eq(participants.id, participantId), eq(participants.eventId, eventId)));
    revalidatePath(`/eventos/${eventId}`, "layout");
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

/** Makes a participant who joined with their own account a co-organizer (or takes the role back). */
export async function setCoOrganizer(eventId: string, participantId: string, on: boolean): Promise<ActionResult> {
  try {
    const { u } = await mainOwnerEvent(eventId);
    const [p] = await db
      .select({ userId: participants.userId })
      .from(participants)
      .where(and(eq(participants.id, participantId), eq(participants.eventId, eventId)));
    if (!p) return fail("Participante não encontrado");
    if (!p.userId) return fail("Só quem entrou no app com a própria conta pode ser co-organizador.");
    if (p.userId === u.id) return fail("Você já é o organizador.");
    await db.update(participants).set({ coOrganizer: on }).where(eq(participants.id, participantId));
    revalidatePath(`/eventos/${eventId}`, "layout");
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

export async function setGuardian(eventId: string, participantId: string, guardian: string): Promise<ActionResult> {
  try {
    const { u, event } = await ownerEvent(eventId);
    if (isLocked(event)) return fail("Refaça o sorteio para alterar participantes.");
    const [p] = await db
      .select()
      .from(participants)
      .where(and(eq(participants.id, participantId), eq(participants.eventId, eventId)));
    if (!p || p.userId) return fail("Só é possível definir responsável para quem não tem conta");
    let guardianUserId: string | null = null;
    if (guardian === "me") guardianUserId = u.id;
    else if (guardian !== "none") {
      const [g] = await db
        .select({ userId: participants.userId })
        .from(participants)
        .where(and(eq(participants.eventId, eventId), eq(participants.userId, guardian)));
      if (!g) return fail("Responsável inválido");
      guardianUserId = guardian;
    }
    await db.update(participants).set({ guardianUserId }).where(eq(participants.id, participantId));
    revalidatePath(`/eventos/${eventId}`, "layout");
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

const MAX_AVATAR_CHARS = 220_000;

/** Removes a replaced photo from storage unless another card still uses it (cards copy the last photo). */
const IMAGE_DATA_URL = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;
const MAX_WISH_IMAGE_CHARS = 450_000;

/** Deletes a stored image unless some card (copied cards share paths) still uses it as avatar or gift idea. */
async function deleteIfUnused(stored: string) {
  const [stillUsed] = await db
    .select({ id: participants.id })
    .from(participants)
    .where(
      or(
        eq(participants.avatar, stored),
        eq(participants.wishImage, stored),
        sql`${participants.wishItems} @> ${JSON.stringify([{ image: stored }])}::jsonb`,
      ),
    )
    .limit(1);
  if (!stillUsed) await deleteImage(stored).catch(() => {}); // best effort: an orphan file is harmless
}

export async function updateCard(
  participantId: string,
  input: {
    displayName: string;
    nickname?: string;
    cardTitle?: string;
    clothingSize?: string;
    shoeSize?: string;
    wish?: string;
    wishImage?: string | null;
    wishLink?: string | null;
    priceRange?: string;
    funFact?: string;
    notes?: string;
    wishItems?: WishItem[];
    avatar?: string | null;
  },
): Promise<ActionResult> {
  try {
    const u = await user();
    const [p] = await db.select().from(participants).where(eq(participants.id, participantId));
    if (!p || !controls(p, u.id)) return fail("Você não pode editar esta carta");
    const displayName = clean(input.displayName, 60);
    if (!displayName) return fail("Informe o nome");
    let avatar = p.avatar;
    if (input.avatar !== undefined) {
      if (input.avatar === null) avatar = null;
      else if (IMAGE_DATA_URL.test(input.avatar) && input.avatar.length <= MAX_AVATAR_CHARS)
        avatar = await uploadDataUrl(input.avatar); // stored in R2; the row keeps just its app path
      else return fail("Imagem inválida ou muito grande");
    }
    // images were already uploaded by uploadWishImage; only our own R2 paths are kept
    const ownWishImage = (v: unknown) => (typeof v === "string" && isStoredImage(v, "wishes") ? v : null);
    const wishImage = input.wishImage === undefined ? p.wishImage : ownWishImage(input.wishImage);
    const wishItems = (input.wishItems ?? [])
      .map((w) => ({
        text: clean(w?.text, 100) ?? "",
        image: ownWishImage(w?.image),
        link: safeLink(w?.link),
      }))
      .filter((w) => w.text || w.image || w.link)
      .slice(0, MAX_WISH_ITEMS);
    await db
      .update(participants)
      .set({
        displayName,
        nickname: clean(input.nickname, 40),
        cardTitle: clean(input.cardTitle, 40),
        clothingSize: clean(input.clothingSize, 20),
        shoeSize: clean(input.shoeSize, 20),
        wish: clean(input.wish, 140),
        wishImage,
        wishLink: input.wishLink === undefined ? p.wishLink : safeLink(input.wishLink),
        priceRange: clean(input.priceRange, 40),
        funFact: clean(input.funFact, 140),
        notes: clean(input.notes, 300),
        wishItems,
        avatar,
      })
      .where(eq(participants.id, participantId));
    if (p.avatar && p.avatar !== avatar) await deleteIfUnused(p.avatar);
    const kept = new Set([wishImage, ...wishItems.map((w) => w.image)]);
    const before = [p.wishImage, ...toWishItems(p.wishItems).map((w) => w.image)];
    for (const image of before) if (image && !kept.has(image)) await deleteIfUnused(image);
    revalidatePath(`/eventos/${p.eventId}`, "layout");
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

/** Uploads the photo of a gift idea right away (keeps each request small); the path is saved with the card. */
export async function uploadWishImage(
  participantId: string,
  dataUrl: string,
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  try {
    const u = await user();
    const [p] = await db.select().from(participants).where(eq(participants.id, participantId));
    if (!p || !controls(p, u.id)) return { ok: false, error: "Você não pode editar esta carta" };
    if (typeof dataUrl !== "string" || !IMAGE_DATA_URL.test(dataUrl) || dataUrl.length > MAX_WISH_IMAGE_CHARS)
      return { ok: false, error: "Imagem inválida ou muito grande" };
    return { ok: true, path: await uploadDataUrl(dataUrl, "wishes") };
  } catch (e) {
    return { ok: false, error: publicMessage(e) };
  }
}

/**
 * Looks up the product photo of a shop link (og:image…). Returns it as a data URL so the
 * client resizes it like any picked photo and stores it with uploadWishImage.
 */
export async function fetchLinkImage(
  participantId: string,
  link: string,
): Promise<{ ok: true; dataUrl: string } | { ok: false; error: string }> {
  try {
    const u = await user();
    const [p] = await db.select().from(participants).where(eq(participants.id, participantId));
    if (!p || !controls(p, u.id)) return { ok: false, error: "Você não pode editar esta carta" };
    const href = safeLink(link);
    if (!href) return { ok: false, error: "Link inválido" };
    const dataUrl = await productImageDataUrl(href).catch(() => null);
    return dataUrl ? { ok: true, dataUrl } : { ok: false, error: "Não encontrei a foto do produto nesse link." };
  } catch (e) {
    return { ok: false, error: publicMessage(e) };
  }
}

/** After a name change on the profile: use the new name on the user's own cards in every event. */
export async function renameMyCards(name: string): Promise<ActionResult> {
  try {
    const u = await user();
    const displayName = clean(name, 60);
    if (!displayName) return fail("Informe o nome");
    await db.update(participants).set({ displayName }).where(eq(participants.userId, u.id));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

/* ------------------------------ Invite ----------------------------- */

/* ---------------------------- Exclusions --------------------------- */

export async function addExclusion(
  eventId: string,
  giverId: string,
  receiverId: string,
  bothWays: boolean,
): Promise<ActionResult> {
  try {
    const { event } = await ownerEvent(eventId);
    if (isLocked(event)) return fail("Refaça o sorteio para alterar regras.");
    if (giverId === receiverId) return fail("Escolha duas pessoas diferentes");
    const ps = await db
      .select({ id: participants.id })
      .from(participants)
      .where(and(eq(participants.eventId, eventId), inArray(participants.id, [giverId, receiverId])));
    if (ps.length !== 2) return fail("Participantes inválidos");
    const rows = [{ eventId, giverId, receiverId }];
    if (bothWays) rows.push({ eventId, giverId: receiverId, receiverId: giverId });
    await db.insert(exclusions).values(rows).onConflictDoNothing();
    revalidatePath(`/eventos/${eventId}`, "layout");
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

export async function removeExclusion(eventId: string, giverId: string, receiverId: string): Promise<ActionResult> {
  try {
    const { event } = await ownerEvent(eventId);
    if (isLocked(event)) return fail("Refaça o sorteio para alterar regras.");
    await db
      .delete(exclusions)
      .where(
        and(eq(exclusions.eventId, eventId), eq(exclusions.giverId, giverId), eq(exclusions.receiverId, receiverId)),
      );
    revalidatePath(`/eventos/${eventId}`, "layout");
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

/* ------------------------------- Draw ------------------------------ */

export async function runDraw(eventId: string): Promise<ActionResult> {
  try {
    const { event } = await ownerEvent(eventId);
    if (event.drawMode === "participants") return fail("Neste evento cada participante escolhe a própria carta.");
    if (event.drawnAt) return fail("O sorteio já foi feito.");
    const { ps, ex } = await drawRules(event);

    let pairs: Pair[];
    try {
      pairs = draw(
        ps.map((p) => p.id),
        ex,
      );
    } catch (e) {
      if (e instanceof DrawError) return fail(impossibleMessage(e, ps, !!event.avoidEventId));
      throw e;
    }

    await db.transaction(async (tx) => {
      await tx.delete(assignments).where(eq(assignments.eventId, eventId));
      await tx.insert(assignments).values(
        pairs.map((p) => ({
          eventId,
          giverId: p.giverId,
          receiverEnc: encryptId(p.receiverId, assignmentContext(eventId, p.giverId)),
        })),
      );
      await tx.update(events).set({ drawnAt: new Date() }).where(eq(events.id, eventId));
    });
    revalidatePath(`/eventos/${eventId}`, "layout");
    revalidatePath("/");
    const actor = (await user()).id;
    after(() => notifyDrawDone({ ...event, drawnAt: new Date() }, actor));
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

function impossibleMessage(e: DrawError, ps: { id: string; name: string }[], avoiding: boolean) {
  const msg = describeFeasibility(e.feasibility, (id) => ps.find((p) => p.id === id)?.name ?? "?");
  return avoiding && e.feasibility.reason !== "too_few"
    ? `${msg} (a regra "não repetir o ano anterior" também está ativa)`
    : (msg ?? "Sorteio impossível");
}

/** Participants mode: the organizer closes the list and lets everyone pick a face-down card. */
export async function openPicking(eventId: string): Promise<ActionResult> {
  try {
    const { event } = await ownerEvent(eventId);
    if (event.drawMode !== "participants") return fail("Neste evento o sorteio é feito pelo organizador.");
    if (isLocked(event)) return fail("As cartas já foram liberadas.");
    const { ps, ex } = await drawRules(event);
    const f = checkFeasibility(
      ps.map((p) => p.id),
      ex,
    );
    if (!f.ok) return fail(impossibleMessage(new DrawError(f), ps, !!event.avoidEventId));
    await db.update(events).set({ pickOpenedAt: new Date() }).where(eq(events.id, eventId));
    revalidatePath(`/eventos/${eventId}`, "layout");
    revalidatePath("/");
    const actor = (await user()).id;
    after(() => notifyCardsReleased(event, actor));
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

/**
 * Participants mode: `participantId` (controlled by the user) picks a face-down card.
 * Which card was tapped doesn't matter: the receiver is drawn at random among the ones that keep
 * everyone else matchable, under a row lock so two simultaneous picks can't take the same person.
 */
export async function pickCard(eventId: string, participantId: string): Promise<ActionResult> {
  try {
    const u = await user();
    const loaded = await loadEventForUser(eventId, u.id);
    const me = loaded?.mine.find((p) => p.id === participantId);
    if (!loaded || !me) return fail("Sem acesso");
    const result = await db.transaction(async (tx): Promise<ActionResult> => {
      const [event] = await tx.select().from(events).where(eq(events.id, eventId)).for("update");
      if (event.drawMode !== "participants" || !event.pickOpenedAt) return fail("As cartas ainda não foram liberadas.");
      const rows = await tx.select().from(assignments).where(eq(assignments.eventId, eventId));
      if (rows.some((r) => r.giverId === participantId)) return fail("Você já escolheu sua carta.");
      const picked = rows.map((r) => ({
        giverId: r.giverId,
        receiverId: decryptId(r.receiverEnc, assignmentContext(eventId, r.giverId)),
      }));
      const { ps, ex } = await drawRules(event);
      const ids = ps.map((p) => p.id);
      const receiverId = pickReceiver(ids, ex, picked, participantId);
      if (!receiverId) return fail("Não há cartas disponíveis. Peça ao organizador para refazer o sorteio.");
      await tx.insert(assignments).values({
        eventId,
        giverId: participantId,
        receiverEnc: encryptId(receiverId, assignmentContext(eventId, participantId)),
      });
      if (picked.length + 1 === ids.length) {
        await tx.update(events).set({ drawnAt: new Date() }).where(eq(events.id, eventId));
      }
      return { ok: true };
    });
    revalidatePath(`/eventos/${eventId}`, "layout");
    revalidatePath("/");
    return result;
  } catch (e) {
    return fail(publicMessage(e));
  }
}

export async function resetDraw(eventId: string): Promise<ActionResult> {
  try {
    await ownerEvent(eventId);
    await db.transaction(async (tx) => {
      await tx.delete(assignments).where(eq(assignments.eventId, eventId));
      await tx.delete(messages).where(eq(messages.eventId, eventId));
      await tx.update(events).set({ drawnAt: null, pickOpenedAt: null, liveRevealStartedAt: null, lastReminderDays: null }).where(eq(events.id, eventId));
      await tx.update(participants).set({ giftBoughtAt: null }).where(eq(participants.eventId, eventId));
    });
    revalidatePath(`/eventos/${eventId}`, "layout");
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

/* --------------------------- Gift progress -------------------------- */

/** The giver marks (or unmarks) the gift for the person they drew as bought. */
export async function setGiftBought(eventId: string, participantId: string, bought: boolean): Promise<ActionResult> {
  try {
    const u = await user();
    const loaded = await loadEventForUser(eventId, u.id);
    const me = loaded?.mine.find((p) => p.id === participantId);
    if (!loaded || !me) return fail("Sem acesso");
    if (!isRevealed(loaded.event) || !(await receiverOf(eventId, me.id)))
      return fail("Você ainda não sabe quem tirou.");
    await db
      .update(participants)
      .set({ giftBoughtAt: bought ? new Date() : null })
      .where(eq(participants.id, me.id));
    revalidatePath(`/eventos/${eventId}`, "layout");
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

/** Records the first time someone flipped their secret friend card (the event list shows "Já viu a carta"). */
export async function markCardSeen(eventId: string, participantId: string): Promise<ActionResult> {
  try {
    const u = await user();
    const loaded = await loadEventForUser(eventId, u.id);
    const me = loaded?.mine.find((p) => p.id === participantId);
    if (!loaded || !me) return fail("Sem acesso");
    if (me.cardSeenAt) return { ok: true };
    if (!isRevealed(loaded.event) || !(await receiverOf(eventId, me.id))) return fail("Você ainda não sabe quem tirou.");
    await db
      .update(participants)
      .set({ cardSeenAt: new Date() })
      .where(and(eq(participants.id, me.id), isNull(participants.cardSeenAt)));
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

/* ---------------------------- Live reveal --------------------------- */

export type RevealStep = {
  giver: { id: string; displayName: string; nickname: string | null; avatar: string | null };
  receiver: CardData;
  newRound: boolean;
};

/**
 * Organizer only, once the draw is done and its reveal time came: every pair, in reveal order, for the
 * "revelação ao vivo" screen. The first call records the start time, which every participant sees.
 */
export async function startLiveReveal(
  eventId: string,
): Promise<{ ok: true; steps: RevealStep[] } | { ok: false; error: string }> {
  try {
    const { event } = await ownerEvent(eventId);
    if (!event.drawnAt) return { ok: false, error: "O sorteio ainda não foi feito." };
    if (!revealTimeReached(event)) return { ok: false, error: "A revelação ainda não chegou na data marcada." };
    const cards = await db
      .select(cardColumns)
      .from(participants)
      .where(eq(participants.eventId, eventId))
      .orderBy(asc(participants.createdAt));
    const byId = new Map(cards.map((c) => [c.id, { ...c, wishItems: toWishItems(c.wishItems) }]));
    const order = revealOrder(
      cards.map((c) => c.id),
      await allPairs(eventId),
    );
    if (!event.liveRevealStartedAt)
      await db.update(events).set({ liveRevealStartedAt: new Date() }).where(eq(events.id, eventId));
    revalidatePath(`/eventos/${eventId}`, "layout");
    const steps = order.flatMap(({ giverId, receiverId, newRound }) => {
      const g = byId.get(giverId);
      const r = byId.get(receiverId);
      if (!g || !r) return [];
      return [{ giver: { id: g.id, displayName: g.displayName, nickname: g.nickname, avatar: g.avatar }, receiver: r, newRound }];
    });
    return { ok: true, steps };
  } catch (e) {
    return { ok: false, error: publicMessage(e) };
  }
}

/* ----------------------------- Messages ---------------------------- */

export type ChatMessage = { id: string; mine: boolean; body: string; createdAt: string };
export type Threads = { toReceiver: ChatMessage[]; fromGiver: ChatMessage[] | null; unread: Unread };

async function threadContext(eventId: string, participantId: string) {
  const u = await user();
  const loaded = await loadEventForUser(eventId, u.id);
  const me = loaded?.mine.find((p) => p.id === participantId);
  if (!loaded || !me) throw new UserError("Sem acesso");
  if (!isRevealed(loaded.event)) throw new UserError("Os recados abrem quando o sorteio for revelado.");
  return { event: loaded.event, me, u };
}

/** Loads both threads; `viewing` marks that thread as read up to the newest message just loaded. */
export async function getThreads(
  eventId: string,
  participantId: string,
  viewing?: "receiver" | "giver",
): Promise<Threads> {
  const { me } = await threadContext(eventId, participantId);
  const load = (giverId: string, iAmGiver: boolean) =>
    db
      .select()
      .from(messages)
      .where(and(eq(messages.eventId, eventId), eq(messages.giverId, giverId)))
      .orderBy(asc(messages.createdAt))
      .limit(200)
      .then((rows) =>
        rows.map((m) => ({
          id: m.id,
          mine: m.fromGiver === iAmGiver,
          body: m.body,
          createdAt: m.createdAt.toISOString(),
        })),
      );
  const giver = await giverOf(eventId, participantId);
  const toReceiver = await load(participantId, true);
  const fromGiver = giver ? await load(giver, false) : null;

  const seen = viewing === "receiver" ? toReceiver : viewing === "giver" ? fromGiver : null;
  const newest = seen?.filter((m) => !m.mine).at(-1)?.createdAt;
  const read = { readToReceiverAt: me.readToReceiverAt, readFromGiverAt: me.readFromGiverAt };
  if (newest) {
    const at = new Date(newest);
    const key = viewing === "receiver" ? "readToReceiverAt" : "readFromGiverAt";
    if (!read[key] || read[key] < at) {
      read[key] = at;
      await db
        .update(participants)
        .set({ [key]: at })
        .where(eq(participants.id, participantId));
    }
  }
  return { toReceiver, fromGiver, unread: await unreadCounts(eventId, { id: participantId, ...read }) };
}

/** Unread counts for the tab badges (polled while the event page is open). */
export async function getUnread(eventId: string, participantId: string): Promise<Unread> {
  try {
    const { me } = await threadContext(eventId, participantId);
    return unreadCounts(eventId, me);
  } catch {
    // not revealed yet / no access (e.g. the draw was redone): nothing to notify
    return { toReceiver: 0, fromGiver: 0 };
  }
}

export async function sendMessage(
  eventId: string,
  participantId: string,
  to: "receiver" | "giver",
  body: string,
): Promise<ActionResult> {
  try {
    const { event, u } = await threadContext(eventId, participantId);
    const text = clean(body, 500);
    if (!text) return fail("Escreva uma mensagem");
    const thread = to === "receiver" ? participantId : await giverOf(eventId, participantId);
    if (thread) {
      // anti-spam: at most 10 recados per minute from one side of a thread (each one also sends a push)
      const [{ n }] = await db
        .select({ n: count() })
        .from(messages)
        .where(
          and(
            eq(messages.giverId, thread),
            eq(messages.fromGiver, to === "receiver"),
            gt(messages.createdAt, new Date(Date.now() - 60_000)),
          ),
        );
      if (n >= 10) return fail("Calma! Espere um pouquinho antes de mandar mais recados.");
    }
    let recipient: string;
    if (to === "receiver") {
      const receiver = await receiverOf(eventId, participantId);
      if (!receiver) return fail("Sorteio não encontrado");
      await db.insert(messages).values({ eventId, giverId: participantId, fromGiver: true, body: text });
      recipient = receiver;
    } else {
      const giver = await giverOf(eventId, participantId);
      if (!giver) return fail("Sorteio não encontrado");
      await db.insert(messages).values({ eventId, giverId: giver, fromGiver: false, body: text });
      recipient = giver;
    }
    after(() => notifyNewMessage(event, recipient, u.id));
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

/* -------------------------- Push notifications -------------------------- */

export type PushSubscriptionInput = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Saves this device's push subscription for the signed-in user (a device moves to whoever signs in on it). */
export async function savePushSubscription(sub: PushSubscriptionInput): Promise<ActionResult> {
  try {
    const u = await user();
    const endpoint = String(sub?.endpoint ?? "");
    const p256dh = String(sub?.keys?.p256dh ?? "");
    const auth = String(sub?.keys?.auth ?? "");
    let url: URL;
    try {
      url = new URL(endpoint);
    } catch {
      return fail("Inscrição inválida");
    }
    // only the browsers' push services: the server POSTs to this URL, so it must not be an arbitrary host
    const host = url.hostname;
    const pushHost =
      host === "fcm.googleapis.com" ||
      host === "updates.push.services.mozilla.com" ||
      host === "web.push.apple.com" ||
      host.endsWith(".push.apple.com") ||
      host.endsWith(".notify.windows.com");
    if (url.protocol !== "https:" || url.port || !pushHost || endpoint.length > 1000 || !p256dh || p256dh.length > 200 || !auth || auth.length > 100)
      return fail("Inscrição inválida");
    await db
      .insert(pushSubscriptions)
      .values({ userId: u.id, endpoint, p256dh, auth })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: u.id, p256dh, auth } });
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}

/** Turns notifications off for this device (also called on sign-out). */
export async function deletePushSubscription(endpoint: string): Promise<ActionResult> {
  try {
    const u = await user();
    await db
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.endpoint, String(endpoint)), eq(pushSubscriptions.userId, u.id)));
    return { ok: true };
  } catch (e) {
    return fail(publicMessage(e));
  }
}
