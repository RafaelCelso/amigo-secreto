"use server";

import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { assignments, events, exclusions, messages, participants } from "@/db/schema";
import { getUser, type SessionUser } from "@/lib/auth/server";
import { copyCard, lastCardOf } from "@/lib/cards";
import { decryptId, encryptId, newInviteCode } from "@/lib/crypto";
import { checkFeasibility, describeFeasibility, draw, DrawError, pickReceiver, type Pair } from "@/lib/draw";
import { drawRules } from "@/lib/drawRules";
import { productImageDataUrl } from "@/lib/linkImage";
import { deleteImage, isStoredImage, uploadDataUrl } from "@/lib/storage";
import { MAX_WISH_ITEMS, safeLink, toWishItems, type WishItem } from "@/lib/wish";
import {
  assignmentContext,
  controls,
  giverOf,
  isLocked,
  isRevealed,
  loadEventForUser,
  receiverOf,
  unreadCounts,
  type Unread,
} from "@/lib/events";

export type ActionResult = { ok: true } | { ok: false; error: string };

const fail = (error: string): ActionResult => ({ ok: false, error });

async function user(): Promise<SessionUser> {
  const u = await getUser();
  if (!u) throw new Error("Não autenticado");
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
  if (!loaded || !loaded.isOwner) throw new Error("Apenas o organizador pode fazer isso.");
  return { u, ...loaded };
}

/* ----------------------------- Events ----------------------------- */

export async function createEvent(formData: FormData) {
  const u = await user();
  const name = clean(formData.get("name"), 80);
  if (!name) throw new Error("Dê um nome ao evento");
  const revealMode = formData.get("revealMode") === "scheduled" ? "scheduled" : "immediate";
  const revealAt = revealMode === "scheduled" ? parseDate(clean(formData.get("revealAt"))) : null;

  let inviteCode = newInviteCode();
  for (let i = 0; i < 5; i++) {
    const [exists] = await db.select({ id: events.id }).from(events).where(eq(events.inviteCode, inviteCode));
    if (!exists) break;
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
    await db
      .update(events)
      .set({
        name,
        suggestedValue: clean(formData.get("suggestedValue"), 40),
        exchangeDate: parseDate(clean(formData.get("exchangeDate"))),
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
    return fail((e as Error).message);
  }
}

export async function deleteEvent(eventId: string) {
  await ownerEvent(eventId);
  await db.delete(events).where(eq(events.id, eventId));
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
    return fail((e as Error).message);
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
    return fail((e as Error).message);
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
    return fail((e as Error).message);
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
    return fail((e as Error).message);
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
    return { ok: false, error: (e as Error).message };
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
    return { ok: false, error: (e as Error).message };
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
    return fail((e as Error).message);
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
    return fail((e as Error).message);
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
    return fail((e as Error).message);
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
    return { ok: true };
  } catch (e) {
    return fail((e as Error).message);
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
    return { ok: true };
  } catch (e) {
    return fail((e as Error).message);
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
    return fail((e as Error).message);
  }
}

export async function resetDraw(eventId: string): Promise<ActionResult> {
  try {
    await ownerEvent(eventId);
    await db.transaction(async (tx) => {
      await tx.delete(assignments).where(eq(assignments.eventId, eventId));
      await tx.delete(messages).where(eq(messages.eventId, eventId));
      await tx.update(events).set({ drawnAt: null, pickOpenedAt: null }).where(eq(events.id, eventId));
    });
    revalidatePath(`/eventos/${eventId}`, "layout");
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return fail((e as Error).message);
  }
}

/* ----------------------------- Messages ---------------------------- */

export type ChatMessage = { id: string; mine: boolean; body: string; createdAt: string };
export type Threads = { toReceiver: ChatMessage[]; fromGiver: ChatMessage[] | null; unread: Unread };

async function threadContext(eventId: string, participantId: string) {
  const u = await user();
  const loaded = await loadEventForUser(eventId, u.id);
  const me = loaded?.mine.find((p) => p.id === participantId);
  if (!loaded || !me) throw new Error("Sem acesso");
  if (!isRevealed(loaded.event)) throw new Error("Os recados abrem quando o sorteio for revelado.");
  return { event: loaded.event, me };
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
    await threadContext(eventId, participantId);
    const text = clean(body, 500);
    if (!text) return fail("Escreva uma mensagem");
    if (to === "receiver") {
      if (!(await receiverOf(eventId, participantId))) return fail("Sorteio não encontrado");
      await db.insert(messages).values({ eventId, giverId: participantId, fromGiver: true, body: text });
    } else {
      const giver = await giverOf(eventId, participantId);
      if (!giver) return fail("Sorteio não encontrado");
      await db.insert(messages).values({ eventId, giverId: giver, fromGiver: false, body: text });
    }
    return { ok: true };
  } catch (e) {
    return fail((e as Error).message);
  }
}
