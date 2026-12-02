import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { db } from "@/db";
import { deletedInvites, events } from "@/db/schema";
import { requireUser } from "@/lib/auth/server";
import { addUserAsParticipant } from "@/lib/cards";
import { isLocked, loadEventForUser } from "@/lib/events";

export const metadata = { title: "Entrar no sorteio" };

/** Opening the invite link (or typing the code) joins the event right away, under the account's name. */
export default async function JoinPage({ params }: PageProps<"/entrar/[code]">) {
  const { code: raw } = await params;
  const code = raw.toUpperCase();
  const user = await requireUser(`/entrar/${code}`);
  const [event] = await db.select().from(events).where(eq(events.inviteCode, code));

  if (!event) {
    const [deleted] = await db.select().from(deletedInvites).where(eq(deletedInvites.code, code));
    if (deleted) {
      return (
        <AppShell back="/" title="Evento excluído" userName={user.name}>
          <div className="panel text-center">
            <p className="text-xl font-bold">O sorteio “{deleted.eventName}” foi excluído pelo organizador.</p>
            <p className="mt-2 text-ink-soft">Este código não vale mais. Se houver um novo sorteio, peça o novo código a quem organiza.</p>
          </div>
        </AppShell>
      );
    }
    return (
      <AppShell back="/" title="Código inválido" userName={user.name}>
        <div className="panel text-center">
          <p className="text-xl font-bold">Não encontramos o sorteio “{code}”.</p>
          <p className="mt-2 text-ink-soft">Confira o código com quem organizou.</p>
        </div>
      </AppShell>
    );
  }

  const loaded = await loadEventForUser(event.id, user.id);
  if (loaded?.mine.some((p) => p.userId === user.id)) redirect(`/eventos/${event.id}`);

  if (isLocked(event)) {
    return (
      <AppShell back="/" title="Convite" userName={user.name}>
        <div className="panel text-center">
          <p className="text-xl font-bold">
            {event.drawnAt
              ? `O sorteio de “${event.name}” já foi feito.`
              : `A escolha das cartas de “${event.name}” já começou.`}
          </p>
          <p className="mt-2 text-ink-soft">Peça ao organizador para refazer o sorteio com você incluído.</p>
        </div>
      </AppShell>
    );
  }

  await addUserAsParticipant(event.id, user);
  redirect(`/eventos/${event.id}`);
}
