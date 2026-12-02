"use client";

import { Spinner } from "./Spinner";
import { CheckIcon } from "./CheckIcon";
import { loading } from "@/lib/loading";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import {
  addExclusion,
  addParticipant,
  deleteEvent,
  openPicking,
  removeExclusion,
  removeParticipant,
  resetDraw,
  runDraw,
  setCoOrganizer,
  setGuardian,
  updateEventSettings,
  type ActionResult,
} from "@/app/actions";
import { checkFeasibility, describeFeasibility } from "@/lib/draw";
import { sounds } from "@/lib/sound";
import { BubbleTabs, type TabItem } from "./BubbleTabs";
import { DateField } from "./DateField";
import { DrawModeFields } from "./DrawModeFields";
import { RevealFields } from "./RevealFields";
import { toast } from "@/lib/toast";

type Person = {
  id: string;
  displayName: string;
  nickname: string | null;
  linked: boolean;
  userId: string | null;
  guardianUserId: string | null;
  coOrganizer: boolean;
};

type EventInfo = {
  id: string;
  name: string;
  inviteCode: string;
  suggestedValue: string | null;
  exchangeDate: string | null;
  revealMode: "immediate" | "scheduled";
  revealAt: string | null;
  avoidEventId: string | null;
  drawMode: "organizer" | "participants";
  drawn: boolean;
  /** participants mode: the organizer released the cards (list locked) */
  picking: boolean;
  /** participants mode: how many already picked their card */
  pickedCount: number;
  /** names of the people who haven't marked "já comprei" yet (once the pairs are revealed) */
  notBought: string[] | null;
  /** the reveal time came, so the live reveal can be run */
  revealReady: boolean;
  liveRevealStartedAt: string | null;
};

export function ConfigView({
  me,
  isMainOwner,
  ownerUserId,
  event,
  people,
  exclusions,
  previous,
}: {
  me: string;
  /** created the event (co-organizers can't delete it or pick co-organizers) */
  isMainOwner: boolean;
  ownerUserId: string;
  event: EventInfo;
  people: Person[];
  exclusions: { giverId: string; receiverId: string }[];
  previous: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  // which button started the running action, so only that one spins
  const [running, setRunning] = useState<string | null>(null);
  const busy = (key: string) => pending && running === key;
  const [confirm, setConfirm] = useState<null | "draw" | "open" | "reset" | "delete">(null);
  const [tab, setTab] = useState<ConfigTab>("sorteio");

  const nameOf = (id: string) => people.find((p) => p.id === id)?.displayName ?? "?";
  const members = people.filter((p) => p.userId);
  const guardianName = (uid: string) =>
    uid === me ? "você" : (members.find((m) => m.userId === uid)?.displayName ?? "outra pessoa");

  const feasibility = useMemo(
    () =>
      checkFeasibility(
        people.map((p) => p.id),
        exclusions,
      ),
    [people, exclusions],
  );
  const problem = describeFeasibility(feasibility, nameOf);

  const act = (fn: () => Promise<ActionResult>, ok?: string, fanfare = false, key: string | null = null) => {
    setRunning(key);
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        sounds.error();
        toast.error(res.error);
      } else {
        if (ok) toast.success(ok);
        if (fanfare) sounds.success();
        router.refresh();
      }
    });
  };

  // Group symmetric exclusions as "A ↔ B".
  const pairs = useMemo(() => {
    const seen = new Set<string>();
    const out: { a: string; b: string; both: boolean }[] = [];
    for (const e of exclusions) {
      const key = `${e.giverId}>${e.receiverId}`;
      if (seen.has(key)) continue;
      const both = exclusions.some((x) => x.giverId === e.receiverId && x.receiverId === e.giverId);
      seen.add(key);
      if (both) seen.add(`${e.receiverId}>${e.giverId}`);
      out.push({ a: e.giverId, b: e.receiverId, both });
    }
    return out;
  }, [exclusions]);

  const locked = event.drawn || event.picking;
  const byParticipants = event.drawMode === "participants";

  return (
    <div className="flex flex-col gap-5">
      <InviteCard code={event.inviteCode} name={event.name} />

      <BubbleTabs
        tabs={
          [
            { key: "sorteio", icon: "🎲", label: "Sorteio" },
            { key: "pessoas", icon: "👥", label: "Pessoas", extra: <Count n={people.length} label="participantes" /> },
            { key: "regras", icon: "🚫", label: "Regras", extra: <Count n={pairs.length} label="regras" /> },
            { key: "ajustes", icon: "⚙️", label: "Ajustes" },
          ] satisfies TabItem<ConfigTab>[]
        }
        value={tab}
        onChange={setTab}
        label="Seções da organização"
      />

      {/* All panels stay mounted (hidden when inactive) so a half-filled form survives a tab switch. */}
      {/* Draw */}
      <Panel show={tab === "sorteio"}>
      <Section
        title={event.drawn ? <>Sorteio realizado <CheckIcon /></> : event.picking ? "Escolha das cartas 🃏" : "Sorteio"}
      >
        {locked ? (
          <>
            {event.picking && !event.drawn ? (
              <>
                <p className="rounded-xl bg-surface-2 p-3 text-lg font-bold">
                  {event.pickedCount} de {people.length} já escolheram a carta
                </p>
                <div aria-hidden className="h-3 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full rounded-full bg-ok transition-[width]"
                    style={{ width: `${(event.pickedCount / Math.max(1, people.length)) * 100}%` }}
                  />
                </div>
                <p className="text-ink-soft">
                  Cada participante abre o evento e escolhe uma carta virada. Dependentes são escolhidos por quem cuida
                  da carta deles. Ninguém (nem você) vê quem tirou quem.
                </p>
              </>
            ) : (
              <p className="text-ink-soft">
                Ninguém (nem você) consegue ver quem tirou quem. Cada um vê apenas a própria carta.
              </p>
            )}
            {event.drawn && event.notBought && <GiftProgress total={people.length} notBought={event.notBought} />}
            {event.drawn && <LiveRevealLink eventId={event.id} ready={event.revealReady} startedAt={event.liveRevealStartedAt} />}
            <button
              type="button"
              className="btn-danger w-full"
              disabled={pending}
              {...loading(busy("reset"))}
              onClick={() => setConfirm("reset")}
            >
              Refazer sorteio
            </button>
          </>
        ) : (
          <>
            <p className="text-ink-soft">
              {people.length} participante{people.length === 1 ? "" : "s"} · {pairs.length} regra
              {pairs.length === 1 ? "" : "s"} de bloqueio ·{" "}
              {byParticipants ? "cada um escolhe sua carta" : "sorteio feito por você"}
            </p>
            {problem ? (
              <p className="rounded-xl bg-yellow/40 p-3 font-bold">⚠️ {problem}</p>
            ) : (
              <p className="rounded-xl bg-green-50 p-3 font-bold text-green-800"><CheckIcon /> Tudo certo, o sorteio é possível.</p>
            )}
            <button
              type="button"
              className="btn-primary w-full !min-h-14 !text-xl"
              disabled={pending || !!problem}
              {...loading(busy("draw"))}
              onClick={() => setConfirm(byParticipants ? "open" : "draw")}
            >
              {byParticipants ? "🃏 Liberar as cartas" : "🎲 Realizar sorteio"}
            </button>
            {byParticipants && (
              <p className="text-sm text-ink-soft">
                Libere quando todo mundo já tiver entrado com o código: a partir daí a lista fica fechada.
              </p>
            )}
          </>
        )}
      </Section>
      </Panel>

      {/* Participants */}
      <Panel show={tab === "pessoas"}>
      <Section title={`Participantes (${people.length})`}>
        <ul className="flex flex-col gap-2">
          {people.map((p) => (
            <li key={p.id} className="flex flex-col gap-2 rounded-2xl bg-surface-2 p-3">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-bold">
                    {p.displayName}
                    {p.userId === me && <span className="text-ink-soft"> (você)</span>}
                  </span>
                  <span className="text-sm text-ink-soft">
                    {p.linked
                      ? <><CheckIcon /> Entrou no app</>
                      : p.guardianUserId
                        ? `👤 Dependente · gerenciado por ${guardianName(p.guardianUserId)}`
                        : "⏳ Ainda não entrou com o código"}
                  </span>
                  {(p.userId === ownerUserId || p.coOrganizer) && (
                    <span className="mt-1 block">
                      <span className="chip bg-yellow text-ink">
                        {p.userId === ownerUserId ? "👑 Organizador" : "⭐ Co-organizador"}
                      </span>
                    </span>
                  )}
                </span>
                {!locked && (
                  <button
                    type="button"
                    aria-label={`Remover ${p.displayName}`}
                    disabled={pending}
                    aria-busy={busy(`rm-${p.id}`)}
                    onClick={() => act(() => removeParticipant(event.id, p.id), undefined, false, `rm-${p.id}`)}
                    className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-xl text-danger"
                  >
                    {busy(`rm-${p.id}`) ? <Spinner /> : "🗑"}
                  </button>
                )}
              </div>
              {isMainOwner && p.linked && p.userId !== me && (
                <button
                  type="button"
                  disabled={pending}
                  aria-pressed={p.coOrganizer}
                  {...loading(busy(`co-${p.id}`))}
                  onClick={() =>
                    act(
                      () => setCoOrganizer(event.id, p.id, !p.coOrganizer),
                      p.coOrganizer
                        ? `${p.displayName} não é mais co-organizador.`
                        : `${p.displayName} agora é co-organizador! ⭐`,
                      false,
                      `co-${p.id}`,
                    )
                  }
                  className="self-start rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                >
                  {p.coOrganizer ? "Tirar de co-organizador" : "⭐ Tornar co-organizador"}
                </button>
              )}
              {!p.linked && (
                <label className="flex items-center gap-2 text-sm">
                  <span className="font-bold text-ink-soft">Responsável:</span>
                  <select
                    className="input !min-h-10 !text-base"
                    value={p.guardianUserId ? (p.guardianUserId === me ? "me" : p.guardianUserId) : "none"}
                    disabled={pending || locked}
                    onChange={(e) => act(() => setGuardian(event.id, p.id, e.target.value))}
                  >
                    <option value="none">Ninguém (vai entrar sozinho)</option>
                    <option value="me">Eu</option>
                    {members
                      .filter((m) => m.userId !== me)
                      .map((m) => (
                        <option key={m.id} value={m.userId!}>
                          {m.displayName}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </li>
          ))}
        </ul>
        <p className="rounded-xl bg-surface-2 p-3 text-sm text-ink-soft">
          ⭐ <b className="text-ink">Co-organizador</b>: alguém que ajuda você a cuidar do sorteio (participantes, regras,
          sorteio e revelação), mas não pode excluir o evento.{" "}
          {isMainOwner
            ? "Para convidar, mande o código para a pessoa entrar no app e toque em “Tornar co-organizador” ao lado do nome dela."
            : "Só quem criou o evento escolhe os co-organizadores."}{" "}
          Ninguém (nem os organizadores) vê quem tirou quem.
        </p>
        {!locked && <AddPerson eventId={event.id} members={members.filter((m) => m.userId !== me)} act={act} pending={pending} busy={busy("add-person")} />}
      </Section>
      </Panel>

      {/* Exclusions */}
      <Panel show={tab === "regras"}>
      <Section title="Quem não pode tirar quem">
        <p className="text-sm text-ink-soft">Ex.: casais, pais e filhos pequenos.</p>
        {pairs.length > 0 && (
          <ul className="flex flex-col gap-2">
            {pairs.map((x) => (
              <li key={`${x.a}-${x.b}`} className="flex items-center gap-2 rounded-2xl bg-surface-2 p-3 font-bold">
                <span className="min-w-0 flex-1">
                  {nameOf(x.a)} {x.both ? "↔" : "→"} {nameOf(x.b)}
                  <span className="block text-sm font-normal text-ink-soft">
                    {x.both ? "Não se tiram" : `${nameOf(x.a)} não tira ${nameOf(x.b)}`}
                  </span>
                </span>
                {!locked && (
                  <button
                    type="button"
                    aria-label="Remover regra"
                    disabled={pending}
                    aria-busy={busy(`rule-${x.a}-${x.b}`)}
                    onClick={() =>
                      act(
                        async () => {
                          const r = await removeExclusion(event.id, x.a, x.b);
                          if (r.ok && x.both) return removeExclusion(event.id, x.b, x.a);
                          return r;
                        },
                        undefined,
                        false,
                        `rule-${x.a}-${x.b}`,
                      )
                    }
                    className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-xl text-danger"
                  >
                    {busy(`rule-${x.a}-${x.b}`) ? <Spinner /> : "🗑"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!locked && people.length >= 2 && <AddRule eventId={event.id} people={people} act={act} pending={pending} busy={busy("add-rule")} />}
      </Section>
      </Panel>

      {/* Settings */}
      <Panel show={tab === "ajustes"}>
      <Section title="Configurações">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            act(() => updateEventSettings(event.id, fd), "Configurações salvas.", false, "settings");
          }}
        >
          <label className="field">
            <span className="label">Nome do evento</span>
            <input name="name" defaultValue={event.name} maxLength={80} required className="input" />
          </label>
          <label className="field">
            <span className="label">Valor sugerido</span>
            <input name="suggestedValue" defaultValue={event.suggestedValue ?? ""} maxLength={40} className="input" />
          </label>
          <DateField name="exchangeDate" label="Data da troca" defaultValue={event.exchangeDate} />
          <DrawModeFields key={event.drawMode} defaultMode={event.drawMode} disabled={locked} />
          <RevealFields defaultMode={event.revealMode} defaultAt={event.revealAt} />
          {previous.length > 0 && (
            <label className="field">
              <span className="label">Não repetir os pares de</span>
              <select name="avoidEventId" defaultValue={event.avoidEventId ?? ""} className="input" disabled={locked}>
                <option value="">— Nenhum —</option>
                {previous.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <span className="text-sm text-ink-soft">Aplicado em segredo na hora do sorteio.</span>
            </label>
          )}
          <button type="submit" className="btn-accent w-full" disabled={pending} {...loading(busy("settings"))}>
            Salvar configurações
          </button>
        </form>
      </Section>
      {isMainOwner && (
        <button
          type="button"
          className="btn-ghost w-full !border-danger/60 !text-pink"
          disabled={pending}
          {...loading(busy("delete"))}
          onClick={() => setConfirm("delete")}
        >
          Excluir evento
        </button>
      )}
      </Panel>

      {confirm && (
        <Modal onClose={() => setConfirm(null)}>
          {confirm === "draw" && (
            <>
              <h2 className="game-text text-2xl">Realizar o sorteio?</h2>
              <p>
                Vamos sortear {people.length} pessoas. Depois disso a lista de participantes e as regras ficam travadas.
                Cada um verá apenas quem tirou{event.revealMode === "scheduled" ? ", na data marcada" : ""}.
              </p>
            </>
          )}
          {confirm === "open" && (
            <>
              <h2 className="game-text text-2xl">Liberar as cartas?</h2>
              <p>
                {people.length} pessoas vão poder escolher uma carta virada. A lista de participantes e as regras ficam
                travadas, então confira se todo mundo já entrou.
              </p>
            </>
          )}
          {confirm === "reset" && (
            <>
              <h2 className="game-text text-2xl">Refazer o sorteio?</h2>
              <p>
                O sorteio atual e todos os recados serão apagados. Quem já viu sua carta precisará olhar de novo depois
                do novo sorteio.
              </p>
            </>
          )}
          {confirm === "delete" && (
            <>
              <h2 className="game-text text-2xl">Excluir “{event.name}”?</h2>
              <p>
                Todos os participantes serão removidos e as cartas, o sorteio e os recados serão apagados para sempre. O
                código <b>{event.inviteCode}</b> deixa de funcionar.
              </p>
            </>
          )}
          <div className="mt-2 grid grid-cols-2 gap-3">
            <button type="button" className="btn-neutral" onClick={() => setConfirm(null)}>
              Cancelar
            </button>
            <button
              type="button"
              disabled={pending}
              className={confirm === "draw" || confirm === "open" ? "btn-primary" : "btn-danger"}
              onClick={() => {
                const c = confirm;
                setConfirm(null);
                if (c === "draw") act(() => runDraw(event.id), "Sorteio feito! 🎉 Avise a família para olhar suas cartas.", true, "draw");
                if (c === "open")
                  act(() => openPicking(event.id), "Cartas liberadas! 🃏 Avise a família para escolher a sua.", true, "draw");
                if (c === "reset") act(() => resetDraw(event.id), "Sorteio desfeito. Ajuste o que precisar e sorteie de novo.", false, "reset");
                if (c === "delete") {
                  setRunning("delete");
                  start(() => deleteEvent(event.id));
                }
              }}
            >
              {confirm === "draw" ? "Sortear!" : confirm === "open" ? "Liberar!" : confirm === "reset" ? "Refazer" : "Excluir"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

type ConfigTab = "sorteio" | "pessoas" | "regras" | "ajustes";

/** Small count chip on a tab corner (hidden when zero). */
function GiftProgress({ total, notBought }: { total: number; notBought: string[] }) {
  const bought = total - notBought.length;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border-2 border-surface-2 p-3">
      <p className="text-lg font-bold">
        🛍️ {bought} de {total} já {bought === 1 ? "comprou" : "compraram"} o presente
      </p>
      <div aria-hidden className="h-3 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full bg-ok transition-[width]" style={{ width: `${(bought / Math.max(1, total)) * 100}%` }} />
      </div>
      {notBought.length > 0 ? (
        <p className="text-sm text-ink-soft">
          Ainda não marcaram: <span className="font-bold text-ink">{notBought.join(", ")}</span>. Você não vê para quem é cada presente.
        </p>
      ) : (
        <p className="font-bold text-green-800">🎉 Todo mundo já comprou!</p>
      )}
    </div>
  );
}

function LiveRevealLink({ eventId, ready, startedAt }: { eventId: string; ready: boolean; startedAt: string | null }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border-2 border-surface-2 p-3">
      <p className="text-lg font-bold">🎬 Revelação ao vivo</p>
      <p className="text-sm text-ink-soft">
        No dia da troca, mostre na TV ou no celular: o app chama a vez de cada um e vira a carta de quem ele tirou.
      </p>
      {ready ? (
        <Link href={`/eventos/${eventId}/revelacao`} className="btn-primary w-full">
          {startedAt ? "Abrir a revelação de novo" : "Começar a revelação"}
        </Link>
      ) : (
        <p className="rounded-xl bg-surface-2 p-2 text-sm font-bold">Disponível depois que as cartas forem reveladas.</p>
      )}
    </div>
  );
}

function Count({ n, label }: { n: number; label: string }) {
  if (n <= 0) return null;
  return (
    <span
      aria-label={`${n} ${label}`}
      className="pointer-events-none absolute -right-1.5 -top-2 z-10 grid h-6 min-w-6 place-items-center rounded-full border-2 border-[#1b1530] bg-white px-1.5 text-xs font-extrabold leading-none text-ink shadow-[0_2px_0_#1b1530]"
    >
      {n}
    </span>
  );
}

/** One tab's content; the CSS animation replays whenever a hidden panel is shown again. */
function Panel({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <div role="tabpanel" hidden={!show} className="flex flex-col gap-5 motion-safe:animate-[tab-in_0.2s_ease-out]">
      {children}
    </div>
  );
}

function Section({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="panel flex flex-col gap-3">
      <h2 className="game-text text-2xl">{title}</h2>
      {children}
    </section>
  );
}

function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 grid place-items-end bg-black/60 p-4 sm:place-items-center"
      onClick={onClose}
    >
      <div className="panel flex w-full max-w-md flex-col gap-3 text-lg" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

// narrow phones: icon above the label so "Compartilhar" never breaks mid-word
const INVITE_BTN = "flex-col !gap-0.5 !px-2 whitespace-nowrap leading-tight min-[400px]:flex-row min-[400px]:!gap-2";

function InviteCard({ code, name }: { code: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const link = typeof window !== "undefined" ? `${window.location.origin}/entrar/${code}` : `/entrar/${code}`;
  return (
    <section className="rounded-3xl bg-yellow p-5 text-ink shadow-xl">
      <p className="label !text-ink/70">Código do convite</p>
      <p className="game-text text-5xl tracking-[0.25em]">{code}</p>
      <p className="mt-1 text-sm font-semibold">Mande o código ou o link: quem entrar aparece na lista de participantes automaticamente.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          className={`btn-accent ${INVITE_BTN}`}
          onClick={async () => {
            await navigator.clipboard?.writeText(link).catch(() => {});
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          <span aria-hidden>{copied ? <CheckIcon /> : "📋"}</span>
          <span>{copied ? "Copiado!" : "Copiar link"}</span>
        </button>
        <button
          type="button"
          className={`btn-neutral ${INVITE_BTN}`}
          onClick={() => {
            if (navigator.share)
              navigator
                .share({ title: name, text: `Entre no nosso amigo secreto "${name}" com o código ${code}`, url: link })
                .catch(() => {});
            else navigator.clipboard?.writeText(link);
          }}
        >
          <span aria-hidden>📤</span>
          <span>Compartilhar</span>
        </button>
      </div>
    </section>
  );
}

function AddPerson({
  eventId,
  members,
  act,
  pending,
  busy,
}: {
  eventId: string;
  members: Person[];
  act: (fn: () => Promise<ActionResult>, ok?: string, fanfare?: boolean, key?: string) => void;
  pending: boolean;
  busy: boolean;
}) {
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [guardian, setGuardianValue] = useState("me");
  return (
    <form
      className="mt-1 flex flex-col gap-3 rounded-2xl border-2 border-dashed border-slate-300 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        act(async () => {
          const r = await addParticipant(eventId, { name, nickname, guardian });
          if (r.ok) {
            setName("");
            setNickname("");
            setGuardianValue("me");
          }
          return r;
        }, undefined, false, "add-person");
      }}
    >
      <p className="font-bold">Adicionar quem não tem celular</p>
      <p className="-mt-2 text-sm text-ink-soft">Quem tem celular entra sozinho pelo código do convite.</p>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome" maxLength={60} className="input" aria-label="Nome" />
      <input
        value={nickname}
        onChange={(e) => setNickname(e.target.value)}
        placeholder="Apelido (opcional)"
        maxLength={40}
        className="input"
        aria-label="Apelido"
      />
      <label className="field">
        <span className="label">Quem cuida da carta dele(a)</span>
        <select value={guardian} onChange={(e) => setGuardianValue(e.target.value)} className="input">
          <option value="me">Eu</option>
          {members.map((m) => (
            <option key={m.id} value={m.userId!}>
              {m.displayName}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" disabled={pending || !name.trim()} className="btn-accent w-full" {...loading(busy)}>
        ＋ Adicionar
      </button>
    </form>
  );
}

function AddRule({
  eventId,
  people,
  act,
  pending,
  busy,
}: {
  eventId: string;
  people: Person[];
  act: (fn: () => Promise<ActionResult>, ok?: string, fanfare?: boolean, key?: string) => void;
  pending: boolean;
  busy: boolean;
}) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [both, setBoth] = useState(true);
  return (
    <form
      className="mt-1 flex flex-col gap-3 rounded-2xl border-2 border-dashed border-slate-300 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!a || !b) return;
        act(async () => {
          const r = await addExclusion(eventId, a, b, both);
          if (r.ok) {
            setA("");
            setB("");
          }
          return r;
        }, undefined, false, "add-rule");
      }}
    >
      <p className="font-bold">Adicionar bloqueio</p>
      <select value={a} onChange={(e) => setA(e.target.value)} className="input" aria-label="Pessoa">
        <option value="">Pessoa…</option>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.displayName}
          </option>
        ))}
      </select>
      <p className="text-center font-bold text-ink-soft">{both ? "e" : "não pode tirar"}</p>
      <select value={b} onChange={(e) => setB(e.target.value)} className="input" aria-label="Outra pessoa">
        <option value="">Outra pessoa…</option>
        {people
          .filter((p) => p.id !== a)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.displayName}
            </option>
          ))}
      </select>
      <label className="flex items-center gap-3 font-semibold">
        <input type="checkbox" checked={both} onChange={(e) => setBoth(e.target.checked)} className="size-6 accent-[#1286a0]" />
        Nos dois sentidos (ex.: casal)
      </label>
      <button type="submit" disabled={pending || !a || !b} className="btn-accent w-full" {...loading(busy)}>
        ＋ Adicionar regra
      </button>
    </form>
  );
}
