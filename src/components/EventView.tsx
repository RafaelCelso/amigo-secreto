"use client";

import { loading } from "@/lib/loading";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { getUnread, markCardSeen, setGiftBought } from "@/app/actions";
import { sounds } from "@/lib/sound";
import type { CardData, Unread } from "@/lib/events";
import { Badge } from "./Badge";
import { CheckIcon } from "./CheckIcon";
import { BubbleTabs, TabPanel, type TabItem } from "./BubbleTabs";
import { CardEditor } from "./CardEditor";
import { CardFlip } from "./CardFlip";
import { Floating } from "./Floating";
import { GiftCarousel, type Gift } from "./GiftCarousel";
import { CardBack, GameCard } from "./GameCard";
import { Chat } from "./Chat";
import { PickCards } from "./PickCards";
import { toast } from "@/lib/toast";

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
  giftBought,
  cardSeen,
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
  giftBought: boolean;
  /** already flipped the secret friend card at least once */
  cardSeen: boolean;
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
  const tabs: TabItem<Tab>[] = [
    { key: "amigo", icon: "🎴", label: "Amigo" },
    { key: "carta", icon: "✏️", label: isDependent ? "Carta" : "Minha carta" },
    {
      key: "recados",
      icon: "💌",
      label: "Recados",
      extra: <Badge count={unreadTotal} one="recado novo" many="recados novos" />,
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <BubbleTabs tabs={tabs} value={tab} onChange={setTab} label="Seções do evento" />

      <TabPanel tabKey={tab}>
      {tab === "amigo" && (
        <SecretFriend
          eventId={eventId}
          participantId={me.id}
          name={isDependent ? me.displayName : null}
          phase={phase}
          revealAt={revealAt}
          revealAtLabel={revealAtLabel}
          receiver={receiver}
          giftBought={giftBought}
          cardSeen={cardSeen}
        />
      )}
      {tab === "carta" && <CardEditor card={me} />}
      {tab === "recados" &&
        (revealed ? (
          <Chat eventId={eventId} participantId={me.id} onUnread={onUnread} />
        ) : (
          <p className="panel text-center text-lg">💌 Os recados anônimos abrem quando o sorteio for finalizado.</p>
        ))}
      </TabPanel>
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
  giftBought,
  cardSeen,
}: {
  eventId: string;
  participantId: string;
  name: string | null;
  phase: FriendPhase;
  revealAt: string | null;
  revealAtLabel: string | null;
  receiver: CardData | null;
  giftBought: boolean;
  cardSeen: boolean;
}) {
  const [flipped, setFlipped] = useState(false);
  // first flip: let the event know this person already saw their card (never which card)
  const seenSent = useRef(cardSeen);
  useEffect(() => {
    if (!flipped || seenSent.current) return;
    seenSent.current = true;
    void markCardSeen(eventId, participantId).catch(() => {});
  }, [flipped, eventId, participantId]);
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
          <p className="text-center font-bold text-white"><CheckIcon /> Carta escolhida! Ela será revelada na data marcada.</p>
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
      <GiftBought eventId={eventId} participantId={participantId} initial={giftBought} />
      {flipped && <Tips card={receiver!} />}
    </section>
  );
}

/** "Já comprei o presente" toggle: the organizer only sees how many bought, never who for whom. */
function GiftBought({ eventId, participantId, initial }: { eventId: string; participantId: string; initial: boolean }) {
  const [bought, setBought] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <button
        type="button"
        aria-pressed={bought}
        disabled={busy}
        {...loading(busy)}
        onClick={async () => {
          const next = !bought;
          setBusy(true);
          setBought(next);
          const res = await setGiftBought(eventId, participantId, next).catch(() => ({ ok: false as const, error: "Sem conexão. Tente novamente." }));
          setBusy(false);
          if (!res.ok) {
            setBought(!next);
            toast.error(res.error);
          } else if (next) sounds.success();
        }}
        className={`w-full max-w-[330px] !min-h-14 ${bought ? "btn-ghost !border-green-400 !text-white" : "btn-accent !text-white [-webkit-text-stroke:2.5px_#000] [paint-order:stroke_fill] [text-shadow:0_2px_0_#000]"}`}
      >
        {bought ? <><CheckIcon /> Presente comprado! (toque para desfazer)</> : "🛍️ Já comprei o presente"}
      </button>
    </div>
  );
}

function Tips({ card }: { card: CardData }) {
  const gifts: Gift[] = [
    ...(card.wish || card.wishImage || card.wishLink
      ? [{ text: card.wish ?? "", image: card.wishImage, link: card.wishLink, main: true }]
      : []),
    ...card.wishItems,
  ];
  if (!gifts.length && !card.notes) {
    return <p className="text-center text-on-bg-soft">{card.displayName} ainda não deixou outras dicas.</p>;
  }
  return (
    <div className="panel flex w-full flex-col gap-3 !px-2">
      <h3 className="game-text px-2 text-xl">Lista de presentes de {card.nickname || card.displayName}</h3>
      {gifts.length > 0 && <GiftCarousel gifts={gifts} />}
      {card.notes && <p className="mx-2 whitespace-pre-line rounded-xl bg-yellow/30 p-3">📝 {card.notes}</p>}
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
