import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { LiveReveal } from "@/components/LiveReveal";
import { requireUser } from "@/lib/auth/server";
import { isRevealed, loadEventForUser } from "@/lib/events";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Revelação ao vivo" };

export default async function LiveRevealPage({ params }: PageProps<"/eventos/[id]/revelacao">) {
  const { id } = await params;
  const user = await requireUser(`/eventos/${id}/revelacao`);
  const loaded = await loadEventForUser(id, user.id);
  if (!loaded) notFound();
  // only the organizer runs it, and only once everyone could already see their own card
  if (!loaded.isOwner || !isRevealed(loaded.event)) redirect(`/eventos/${id}/config`);
  const { event } = loaded;

  return (
    <AppShell back={`/eventos/${id}/config`} title="Revelação ao vivo" userName={user.name}>
      <LiveReveal
        eventId={event.id}
        eventName={event.name}
        startedAtLabel={event.liveRevealStartedAt ? formatDateTime(event.liveRevealStartedAt) : null}
      />
    </AppShell>
  );
}
