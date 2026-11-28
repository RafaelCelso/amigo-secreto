"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { getUnread } from "@/app/actions";
import { sounds } from "@/lib/sound";
import type { CardData, Unread } from "@/lib/events";
import { Badge } from "./Badge";
import { CardEditor } from "./CardEditor";
import { CardFlip } from "./CardFlip";
import { Floating } from "./Floating";
import { CardBack, GameCard } from "./GameCard";
import { Chat } from "./Chat";
import { PickCards } from "./PickCards";

/**
 * What the "Amigo" tab shows:
 * - waiting: the draw hasn't happened / the organizer hasn't opened the cards yet
 * - pick: participants mode, this person still has to pick a face-down card
 * - hidden: has a pair, but the reveal time hasn't come
 * - reveal: the receiver card can be flipped
 */
export type FriendPhase =
  | { kind: "waiting"; mode: "organizer" | "participants" }
  | { kind: "pick"; choices: number }
  | { kind: "hidden" }
  | { kind: "reveal" };

type Tab = "amigo" | "carta" | "recados";

export function EventView({
  eventId,
  me,
  isDependent,
  phase,
  revealed,
  revealAt,
  revealAtLabel,
  receiver,
  unread: initialUnread,
}: {
  unread: Unread;
  eventId: string;
  me: CardData;
  isDependent: boolean;
  phase: FriendPhase;
  revealed: boolean;
  revealAt: string | null;
  revealAtLabel: string | null;
  receiver: CardData | null;
}) {
  const [tab, setTab] = useState<Tab>("amigo");
  const [unread, setUnread] = useState(initialUnread);
  const onUnread = useCallback((u: Unread) => setUnread(u), []);
  const unreadTotal = unread.toReceiver + unread.fromGiver;

  // chime when a new message arrives (not for the ones already waiting when the page opened)
  const lastTotal = useRef(unreadTotal);
  useEffect(() => {
    if (unreadTotal > lastTotal.current) sounds.notify();
    lastTotal.current = unreadTotal;
  }, [unreadTotal]);

  // Keep the "Recados" badge fresh while elsewhere on the page (the chat itself polls when open).
  useEffect(() => {
    if (!revealed || tab === "recados") return;
    const t = setInterval(async () => {
      try {
        setUnread(await getUnread(eventId, me.id));
      } catch {
        // offline or session expired: keep the last known counts
      }
    }, 15_000);
    return () => clearInterval(t);
  }, [revealed, tab, eventId, me.id]);
  const tabs: [Tab, string, string][] = [
    ["amigo", "🎴", "Amigo"],
    ["carta", "✏️", isDependent ? "Carta" : "Minha carta"],
    ["recados", "💌", "Recados"],
  ];

  return (
    <div className="flex flex-col gap-5">
      <div
        role="tablist"
        aria-label="Seções do evento"
        className="grid grid-cols-3 gap-1.5 rounded-2xl border-2 border-[#1b1530]/60 bg-[#0b2a5e]/55 p-1.5 shadow-[inset_0_2px_6px_rgba(0,0,0,0.35)]"
      >
        {tabs.map(([key, icon, label]) => {
          const active = tab === key;
          return (
            <button
              key={key}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setTab(key)}
              className={`relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-sm leading-tight transition-all [overflow-wrap:normal] min-[400px]:flex-row min-[400px]:gap-1.5 min-[400px]:text-[15px] ${
                active
                  ? "border-2 border-[#1b1530] bg-[linear-gradient(180deg,#ffe066,#ffc93c_55%,#f5a417)] font-bold text-ink shadow-[inset_0_2px_0_rgba(255,255,255,0.55),0_3px_0_#1b1530]"
                  : "border-2 border-transparent font-semibold text-on-bg-soft hover:bg-white/10 hover:text-white"
              }`}
            >
              <span aria-hidden className="text-base">
                {icon}
              </span>
              {label}
              {key === "recados" && <Badge count={unreadTotal} one="recado novo" many="recados novos" />}
            </button>
          );
        })}
      </div>

      {tab === "amigo" && (
        <SecretFriend
          eventId={eventId}
          participantId={me.id}
          name={isDependent ? me.displayName : null}
          phase={phase}
          revealAt={revealAt}
          revealAtLabel={revealAtLabel}
          receiver={receiver}
        />
      )}
      {tab === "carta" && <CardEditor card={me} />}
      {tab === "recados" &&
        (revealed ? (
          <Chat eventId={eventId} participantId={me.id} onUnread={onUnread} />
        ) : (
          <p className="panel text-center text-lg">💌 Os recados anônimos abrem quando o sorteio for revelado.</p>
        ))}
    </div>
  );
}

function SecretFriend({
  eventId,
  participantId,
  name,
  phase,
  revealAt,
  revealAtLabel,
  receiver,
}: {
  eventId: string;
  participantId: string;
  name: string | null;
  phase: FriendPhase;
  revealAt: string | null;
  revealAtLabel: string | null;
  receiver: CardData | null;
}) {
  const [flipped, setFlipped] = useState(false);
  const [burst, setBurst] = useState(0); // bumps on every reveal to replay the spin/confetti
  const [justPicked, setJustPicked] = useState(false);
  const toggle = () => {
    if (!flipped) setBurst((b) => b + 1);
    setFlipped(!flipped);
  };
  const heading = name ? `Amigo secreto de ${name}` : "Seu amigo secreto";
  const canReveal = phase.kind === "reveal" && !!receiver;

  // Right after picking a card, flip it by itself so the pick flows into the reveal.
  useEffect(() => {
    if (!justPicked || !canReveal) return;
    const t = setTimeout(() => {
      setBurst((b) => b + 1);
      setFlipped(true);
      setJustPicked(false);
    }, 450);
    return () => clearTimeout(t);
  }, [justPicked, canReveal]);

  if (phase.kind === "pick") {
    return (
      <section className="flex flex-col items-center gap-4">
        <h2 className="game-text text-center text-2xl">{name ? `Escolha a carta de ${name}` : "Tire o seu amigo secreto"}</h2>
        <PickCards
          eventId={eventId}
          participantId={participantId}
          count={phase.choices}
          onPicked={() => setJustPicked(true)}
        />
      </section>
    );
  }

  if (!canReveal) {
    const label =
      phase.kind === "waiting"
        ? phase.mode === "participants"
          ? "Aguardando as cartas"
          : "Aguardando o sorteio"
        : "Ainda não revelado";
    return (
      <section className="flex flex-col items-center gap-4">
        <h2 className="game-text text-2xl">{heading}</h2>
        <Floating className="w-full max-w-[330px]">
          <CardBack label={label} />
        </Floating>
        {phase.kind === "hidden" && (
          <p className="text-center font-bold text-white">✅ Carta escolhida! Ela será revelada na data marcada.</p>
        )}
        {phase.kind === "hidden" && revealAt && <Countdown to={revealAt} label={revealAtLabel} />}
        {phase.kind === "waiting" && (
          <p className="text-center text-on-bg-soft">
            {phase.mode === "participants"
              ? "Quando o organizador liberar, você vai escolher uma carta virada para descobrir quem tirou. Enquanto isso, capriche na sua carta!"
              : "Enquanto isso, capriche na sua carta: tamanho, calçado e o presente que você quer ganhar."}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="flex flex-col items-center gap-4">
      <h2 className="game-text text-2xl">{heading}</h2>
      <Floating className="w-full max-w-[330px]">
        <CardFlip
          flipped={flipped}
          burst={burst}
          onToggle={toggle}
          label={flipped ? "Carta revelada. Toque para esconder." : "Carta virada. Toque para revelar."}
          back={<CardBack />}
          front={<GameCard card={receiver!} />}
        />
      </Floating>
      {flipped && <Tips card={receiver!} />}
    </section>
  );
}

function Tips({ card }: { card: CardData }) {
  if (!card.wishItems.length && !card.notes) {
    return <p className="text-center text-on-bg-soft">{card.displayName} ainda não deixou outras dicas.</p>;
  }
  return (
    <div className="panel w-full">
      <h3 className="game-text text-xl">Dicas de {card.nickname || card.displayName}</h3>
      {card.wishItems.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {card.wishItems.map((w, i) => (
            <li key={i} className="flex gap-2 rounded-xl bg-surface-2 px-3 py-2 font-semibold">
              <span aria-hidden>🎁</span>
              {w}
            </li>
          ))}
        </ul>
      )}
      {card.notes && <p className="mt-3 whitespace-pre-line rounded-xl bg-yellow/30 p-3">📝 {card.notes}</p>}
    </div>
  );
}

function Countdown({ to, label }: { to: string; label: string | null }) {
  const router = useRouter();
  const target = new Date(to).getTime();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, target - now);
  useEffect(() => {
    if (left === 0) router.refresh();
  }, [left, router]);
  const s = Math.floor(left / 1000);
  const parts = [
    [Math.floor(s / 86400), "dias"],
    [Math.floor((s % 86400) / 3600), "h"],
    [Math.floor((s % 3600) / 60), "min"],
    [s % 60, "s"],
  ] as const;
  return (
    <div className="flex flex-col items-center gap-2" aria-live="polite">
      <p className="text-on-bg-soft">Revelação em {label}</p>
      <div className="flex gap-2">
        {parts.map(([v, u]) => (
          <span key={u} className="grid min-w-16 place-items-center rounded-2xl bg-white/10 px-2 py-2">
            <span className="game-text text-3xl text-yellow">{v}</span>
            <span className="text-xs font-bold uppercase">{u}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
