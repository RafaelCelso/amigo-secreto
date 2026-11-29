import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { GameCard } from "@/components/GameCard";
import { HeroCard } from "@/components/HeroCard";
import { JoinCodeForm } from "@/components/JoinCodeForm";
import { StatusChip } from "@/components/StatusChip";
import { getUser } from "@/lib/auth/server";
import { eventStatus, listEventsForUser, peopleByEvent, splitActive } from "@/lib/events";
import { Avatar } from "@/components/ParticipantList";
import { formatDate } from "@/lib/format";
import { vapidPublicKey } from "@/lib/push";
import { NotificationPrompt } from "@/components/Notifications";

export default async function Home() {
  const user = await getUser();
  if (!user) return <Landing />;

  const list = await listEventsForUser(user.id);
  const { active, past } = splitActive(list);
  const people = await peopleByEvent(list.map((e) => e.id));

  return (
    <AppShell userName={user.name}>
      <section>
        <p className="text-on-bg-soft">Olá,</p>
        <h1 className="game-text text-4xl leading-tight">{user.name || "família"}! 👋</h1>
      </section>

      <NotificationPrompt publicKey={vapidPublicKey()} />

      <div className="grid grid-cols-1 gap-3">
        <Link href="/eventos/novo" className="btn-primary w-full !min-h-14 !text-xl">
          ＋ Criar sorteio
        </Link>
        <JoinCodeForm />
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="game-text text-2xl">Sorteios ativos</h2>
        {active.length === 0 && (
          <p className="rounded-2xl border-2 border-dashed border-white/25 p-5 text-center text-on-bg-soft">
            Nenhum sorteio ainda. Crie um ou entre com o código que a família te mandou.
          </p>
        )}
        {active.map((e) => (
          <EventRow key={e.id} e={e} people={people.get(e.id) ?? []} />
        ))}
      </section>

      {past.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="game-text text-2xl text-on-bg-soft">Anteriores</h2>
          {past.map((e) => (
            <EventRow key={e.id} e={e} people={people.get(e.id) ?? []} />
          ))}
        </section>
      )}
    </AppShell>
  );
}

function EventRow({
  e,
  people,
}: {
  e: Awaited<ReturnType<typeof listEventsForUser>>[number];
  people: { id: string; displayName: string; avatar: string | null }[];
}) {
  const MAX = 5;
  const extra = people.length - MAX;
  return (
    <Link href={`/eventos/${e.id}`} className="panel flex items-center gap-4 !p-4 transition active:scale-[0.98]">
      <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-2xl bg-surface-2 text-3xl">
        🎄
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate game-text text-xl">{e.name}</span>
        <span className="block text-sm text-ink-soft">
          {e.exchangeDate ? `Troca em ${formatDate(e.exchangeDate)}` : "Sem data de troca"}
          {e.role === "owner" && " · Você organiza"}
          {e.role === "co" && " · Você co-organiza"}
        </span>
        {people.length > 0 && (
          <span className="mt-2 flex items-center" aria-label={`${people.length} participantes`}>
            <span aria-hidden className="flex -space-x-2">
              {people.slice(0, MAX).map((p) => (
                <Avatar key={p.id} p={p} size="size-8 text-xs" />
              ))}
              {extra > 0 && (
                <span className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-[#1b1530] bg-surface-2 text-xs font-extrabold text-ink">
                  +{extra}
                </span>
              )}
            </span>
          </span>
        )}
      </span>
      <StatusChip status={eventStatus(e)} />
    </Link>
  );
}

function Landing() {
  return (
    <AppShell hideHeader>
      <section className="my-auto flex flex-col items-center gap-6 py-4 text-center">
        <HeroCard className="w-60">
          <GameCard
            card={{
              id: "demo-card",
              displayName: "Vovó Lurdes",
              nickname: "Secreto",
              avatar: "/secret-avatar.svg",
              cardTitle: "Rainha do bolo",
              clothingSize: "M",
              shoeSize: "36",
              wish: "Livro de receitas",
              priceRange: "Até R$ 100",
              funFact: "Faz o melhor pudim",
            }}
          />
        </HeroCard>
        <h1 className="game-text text-4xl leading-tight">
          Amigo secreto da <span className="text-yellow">família</span>
        </h1>
        <div className="flex w-full flex-col gap-3">
          <Link href="/auth/sign-up" className="btn-primary w-full !min-h-14 !text-xl">
            Criar conta
          </Link>
          <Link href="/auth/sign-in" className="btn-ghost w-full">
            Já tenho conta
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
