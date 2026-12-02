import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { AutoRefresh } from "@/components/AutoRefresh";
import { CheckIcon } from "@/components/CheckIcon";
import { EventView, type FriendPhase } from "@/components/EventView";
import { ParticipantList } from "@/components/ParticipantList";
import { StatusChip } from "@/components/StatusChip";
import { db } from "@/db";
import { assignments, participants } from "@/db/schema";
import { requireUser } from "@/lib/auth/server";
import { validChoices } from "@/lib/draw";
import { drawRules } from "@/lib/drawRules";
import {
  allPairs,
  cardColumns,
  eventStatus,
  isRevealed,
  loadEventForUser,
  receiverOf,
  revealTimeReached,
  unreadCounts,
  type CardData,
  type Unread,
} from "@/lib/events";
import { formatDate, formatDateTime } from "@/lib/format";
import { toWishItems } from "@/lib/wish";

export default async function EventPage({ params, searchParams }: PageProps<"/eventos/[id]">) {
  const { id } = await params;
  const { p } = await searchParams;
  const user = await requireUser(`/eventos/${id}`);
  const loaded = await loadEventForUser(id, user.id);
  if (!loaded) notFound();
  const { event, isOwner, mine } = loaded;

  const current = mine.find((m) => m.id === p) ?? mine[0];
  const revealed = isRevealed(event);
  const byParticipants = event.drawMode === "participants";

  // Only the controller of `current` ever receives the receiver card (and only once the reveal time came).
  let receiver: CardData | null = null;
  let phase: FriendPhase = { kind: "waiting", mode: event.drawMode };
  const hasPairs = byParticipants ? !!event.pickOpenedAt : !!event.drawnAt;
  if (current && hasPairs) {
    const rid = await receiverOf(event.id, current.id);
    if (!rid) {
      // participants mode, still has to pick: one face-down card per person they can still get
      const { ps, ex } = await drawRules(event);
      const choices = validChoices(
        ps.map((x) => x.id),
        ex,
        await allPairs(event.id),
        current.id,
      ).length;
      phase = { kind: "pick", choices };
    } else if (!revealTimeReached(event)) phase = { kind: "hidden" };
    else {
      phase = { kind: "reveal" };
      const [row] = await db.select(cardColumns).from(participants).where(eq(participants.id, rid));
      if (row) receiver = { ...row, wishItems: toWishItems(row.wishItems) };
    }
  }

  const unread: Unread =
    current && revealed ? await unreadCounts(event.id, current) : { toReceiver: 0, fromGiver: 0 };

  const everyone = await db
    .select({
      id: participants.id,
      displayName: participants.displayName,
      nickname: participants.nickname,
      avatar: participants.avatar,
      userId: participants.userId,
      cardSeenAt: participants.cardSeenAt,
    })
    .from(participants)
    .where(eq(participants.eventId, event.id))
    .orderBy(asc(participants.createdAt));

  // "cada um tira a sua carta": the list marks who already picked (never what they got)
  const pickedIds =
    byParticipants && event.pickOpenedAt
      ? new Set(
          (await db.select({ giverId: assignments.giverId }).from(assignments).where(eq(assignments.eventId, event.id))).map(
            (a) => a.giverId,
          ),
        )
      : null;
  const allPicked = pickedIds !== null && pickedIds.size >= everyone.length;
  // organizer draws everyone at once: instead, mark who already flipped their card
  const seenMode = !byParticipants && revealed;
  const markOf = (x: { id: string; cardSeenAt: Date | null }) =>
    pickedIds ? (pickedIds.has(x.id) ? "Já tirou" : null) : seenMode && x.cardSeenAt ? "Já viu a carta" : null;
  const allMarked = everyone.every((x) => markOf(x));

  const status = eventStatus(event);
  return (
    <AppShell back="/" title={event.name} userName={user.name}>
      {/* while the "Já tirou" / "Já viu a carta" marks are still changing for everyone, keep the page current */}
      {(pickedIds || seenMode) && !allMarked && <AutoRefresh />}
      <section className="flex flex-wrap items-center gap-2 text-on-bg-soft">
        <StatusChip status={status} />
        {allPicked && <span className="chip inline-flex items-center gap-1.5 bg-white/10 text-white"><CheckIcon /> Todos tiraram</span>}
        {event.exchangeDate && <span className="chip bg-white/10 text-white">📅 {formatDate(event.exchangeDate)}</span>}
        {event.suggestedValue && <span className="chip bg-white/10 text-white">💰 {event.suggestedValue}</span>}
        {isOwner && (
          <Link href={`/eventos/${event.id}/config`} className="btn-accent ml-auto !min-h-11 !px-4 !text-base">
            ⚙️ Organizar
          </Link>
        )}
      </section>

      {event.liveRevealStartedAt && (
        <p role="status" className="rounded-2xl border-[3px] border-[#1b1530] bg-yellow p-3 text-center font-bold text-ink shadow-[0_3px_0_#1b1530]">
          🎬 A revelação ao vivo começou em {formatDateTime(event.liveRevealStartedAt)}!
        </p>
      )}

      {mine.length > 1 && (
        <nav aria-label="Ver como" className="scroll-game flex gap-2 overflow-x-auto px-0.5 pb-3 pt-0.5">
          {mine.map((m) => (
            <Link
              key={m.id}
              href={`/eventos/${event.id}?p=${m.id}`}
              replace
              className={`chip shrink-0 !px-4 !py-2 !text-base ${
                m.id === current?.id ? "bg-yellow text-ink" : "bg-white/10 text-white"
              }`}
            >
              {m.userId === user.id ? "Eu" : `👤 ${m.displayName}`}
            </Link>
          ))}
        </nav>
      )}

      <ParticipantList
        people={everyone.map((x) => ({
          id: x.id,
          displayName: x.displayName,
          nickname: x.nickname,
          avatar: x.avatar,
          isMe: x.userId === user.id,
          isDependent: !x.userId,
          mark: markOf(x),
        }))}
      />

      {!current ? (
        <div className="panel text-center">
          <p className="text-lg font-bold">Você organiza este sorteio, mas não está participando.</p>
          <p className="mt-2 text-ink-soft">Por segurança, você não vê quem tirou quem.</p>
        </div>
      ) : (
        <EventView
          key={current.id}
          eventId={event.id}
          me={{
            id: current.id,
            displayName: current.displayName,
            nickname: current.nickname,
            avatar: current.avatar,
            cardTitle: current.cardTitle,
            clothingSize: current.clothingSize,
            shoeSize: current.shoeSize,
            wish: current.wish,
            wishImage: current.wishImage,
            wishLink: current.wishLink,
            priceRange: current.priceRange,
            funFact: current.funFact,
            notes: current.notes,
            wishItems: toWishItems(current.wishItems),
          }}
          isDependent={current.userId !== user.id}
          phase={phase}
          unread={unread}
          revealed={revealed}
          revealAt={event.revealAt?.toISOString() ?? null}
          revealAtLabel={event.revealAt ? formatDateTime(event.revealAt) : null}
          receiver={receiver}
          giftBought={!!current.giftBoughtAt}
          cardSeen={!!current.cardSeenAt}
        />
      )}
    </AppShell>
  );
}

