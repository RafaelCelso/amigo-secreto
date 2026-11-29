import { and, asc, eq, isNotNull, ne } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ConfigView } from "@/components/ConfigView";
import { db } from "@/db";
import { assignments, events, exclusions, participants } from "@/db/schema";
import { requireUser } from "@/lib/auth/server";
import { isRevealed, loadEventForUser, revealTimeReached } from "@/lib/events";

export const metadata = { title: "Organizar" };

export default async function ConfigPage({ params }: PageProps<"/eventos/[id]/config">) {
  const { id } = await params;
  const user = await requireUser(`/eventos/${id}/config`);
  const loaded = await loadEventForUser(id, user.id);
  if (!loaded) notFound();
  if (!loaded.isOwner) redirect(`/eventos/${id}`);
  const { event, isMainOwner } = loaded;

  const [people, ex, previous, picked] = await Promise.all([
    db
      .select({
        id: participants.id,
        displayName: participants.displayName,
        nickname: participants.nickname,
        userId: participants.userId,
        guardianUserId: participants.guardianUserId,
        giftBoughtAt: participants.giftBoughtAt,
        coOrganizer: participants.coOrganizer,
      })
      .from(participants)
      .where(eq(participants.eventId, id))
      .orderBy(asc(participants.createdAt)),
    db
      .select({ giverId: exclusions.giverId, receiverId: exclusions.receiverId })
      .from(exclusions)
      .where(eq(exclusions.eventId, id)),
    db
      .select({ id: events.id, name: events.name })
      .from(events)
      .where(and(eq(events.ownerUserId, user.id), ne(events.id, id), isNotNull(events.drawnAt))),
    db.$count(assignments, eq(assignments.eventId, id)),
  ]);

  return (
    <AppShell back={`/eventos/${id}`} title="Organizar" userName={user.name}>
      <ConfigView
        me={user.id}
        isMainOwner={isMainOwner}
        ownerUserId={event.ownerUserId}
        event={{
          id: event.id,
          name: event.name,
          inviteCode: event.inviteCode,
          suggestedValue: event.suggestedValue,
          exchangeDate: event.exchangeDate?.toISOString() ?? null,
          revealMode: event.revealMode,
          revealAt: event.revealAt?.toISOString() ?? null,
          avoidEventId: event.avoidEventId,
          drawMode: event.drawMode,
          drawn: !!event.drawnAt,
          picking: !!event.pickOpenedAt,
          pickedCount: picked,
          notBought: isRevealed(event) ? people.filter((p) => !p.giftBoughtAt).map((p) => p.nickname || p.displayName) : null,
          revealReady: !!event.drawnAt && revealTimeReached(event),
          liveRevealStartedAt: event.liveRevealStartedAt?.toISOString() ?? null,
        }}
        people={people.map((p) => ({
          id: p.id,
          displayName: p.displayName,
          nickname: p.nickname,
          linked: !!p.userId,
          userId: p.userId,
          guardianUserId: p.guardianUserId,
          coOrganizer: p.coOrganizer,
        }))}
        exclusions={ex}
        previous={previous}
      />
    </AppShell>
  );
}
