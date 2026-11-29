"use client";

import { loading } from "@/lib/loading";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useRef, useState } from "react";
import { startLiveReveal, type RevealStep } from "@/app/actions";
import { sounds } from "@/lib/sound";
import { CardFlip } from "./CardFlip";
import { CardBack, GameCard } from "./GameCard";
import { Avatar } from "./ParticipantList";
import { toast } from "@/lib/toast";

type Stage = { kind: "intro" } | { kind: "turn"; i: number; flipped: boolean } | { kind: "end" };

const nameOf = (p: { displayName: string; nickname: string | null }) => p.nickname || p.displayName;

/**
 * Exchange-day show, run by the organizer on one screen with everyone together:
 * calls each person's turn, flips the card of who they drew, then moves on to the person they drew.
 */
export function LiveReveal({
  eventId,
  eventName,
  startedAtLabel,
}: {
  eventId: string;
  eventName: string;
  startedAtLabel: string | null;
}) {
  const [steps, setSteps] = useState<RevealStep[]>([]);
  const [stage, setStage] = useState<Stage>({ kind: "intro" });
  const [burst, setBurst] = useState(0);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  async function begin() {
    setBusy(true);
    const res = await startLiveReveal(eventId).catch(() => ({ ok: false as const, error: "Sem conexão. Tente novamente." }));
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    if (!res.steps.length) return toast.error("Não há pares para revelar.");
    setSteps(res.steps);
    sounds.success();
    setStage({ kind: "turn", i: 0, flipped: false });
  }

  function flip() {
    if (stage.kind !== "turn" || stage.flipped) return;
    setBurst((b) => b + 1);
    setStage({ ...stage, flipped: true });
  }

  function next() {
    if (stage.kind !== "turn") return;
    sounds.click();
    setStage(stage.i + 1 < steps.length ? { kind: "turn", i: stage.i + 1, flipped: false } : { kind: "end" });
  }

  function fullscreen() {
    const el = box.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void el.requestFullscreen?.().catch(() => {});
  }

  const fade = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { opacity: 0, y: 24 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -24 } };

  return (
    <div
      ref={box}
      className="flex flex-col gap-5 [&:fullscreen]:overflow-y-auto [&:fullscreen]:bg-[radial-gradient(circle_at_top,#3b2a7a,#140f2b)] [&:fullscreen]:p-6"
    >
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 truncate font-bold text-on-bg-soft">{eventName}</p>
        {stage.kind === "turn" && (
          <span className="chip shrink-0 bg-white/10 text-white">
            {stage.i + 1} de {steps.length}
          </span>
        )}
        <button type="button" onClick={fullscreen} className="btn-ghost shrink-0 !min-h-11 !px-3 !text-base">
          ⛶ Tela cheia
        </button>
      </div>

      <AnimatePresence mode="wait">
        {stage.kind === "intro" && (
          <motion.section key="intro" {...fade} className="panel flex flex-col gap-4 text-center">
            <p aria-hidden className="text-6xl">
              🎬
            </p>
            <h2 className="game-text text-3xl">Revelação ao vivo</h2>
            <p className="text-lg">
              O app chama a vez de cada pessoa e vira a carta de quem ela tirou. Quem foi tirado é o próximo a revelar.
            </p>
            <p className="rounded-xl bg-yellow/40 p-3 font-bold">
              ⚠️ Esta tela mostra todos os pares. Use só com todo mundo junto, no dia da troca (de preferência na TV).
            </p>
            {startedAtLabel && <p className="text-sm text-ink-soft">Revelação aberta pela primeira vez em {startedAtLabel}.</p>}
            <button type="button" onClick={begin} disabled={busy} {...loading(busy)} className="btn-primary w-full !min-h-14 !text-xl">
              {busy ? "Preparando…" : "▶️ Começar"}
            </button>
          </motion.section>
        )}

        {stage.kind === "turn" && (
          <motion.section key={`turn-${stage.i}`} {...fade} className="flex flex-col items-center gap-4">
            <Turn step={steps[stage.i]} flipped={stage.flipped} burst={burst} onFlip={flip} />
            {/* the card itself is tapped to flip; the next button shows once it's revealed */}
            {stage.flipped && (
              <button type="button" onClick={next} className="btn-primary w-full max-w-[330px] !min-h-14 !text-xl">
                {stage.i + 1 < steps.length
                  ? steps[stage.i + 1].newRound
                    ? "🔄 Nova rodada"
                    : `▶️ Vez de ${nameOf(steps[stage.i + 1].giver)}`
                  : "🏁 Terminar"}
              </button>
            )}
          </motion.section>
        )}

        {stage.kind === "end" && (
          <motion.section key="end" {...fade} className="panel flex flex-col gap-4 text-center">
            <p aria-hidden className="text-6xl">
              🎉
            </p>
            <h2 className="game-text text-3xl">Todos revelados!</h2>
            <p className="text-lg">Agora é só trocar os presentes. Boas festas! 🎄</p>
            <ul className="flex flex-col gap-2 text-left">
              {steps.map((s) => (
                <li key={s.giver.id} className="flex items-center gap-2 rounded-xl bg-surface-2 p-2 font-bold">
                  <Avatar p={s.giver} size="size-9" />
                  <span className="min-w-0 truncate">{nameOf(s.giver)}</span>
                  <span className="shrink-0" aria-label="tirou">
                    ➜
                  </span>
                  <Avatar p={s.receiver} size="size-9" />
                  <span className="min-w-0 truncate">{nameOf(s.receiver)}</span>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => setStage({ kind: "turn", i: 0, flipped: false })} className="btn-neutral w-full">
              🔁 Rever do começo
            </button>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

function Turn({ step, flipped, burst, onFlip }: { step: RevealStep; flipped: boolean; burst: number; onFlip: () => void }) {
  const giver = nameOf(step.giver);
  return (
    <>
      {step.newRound && !flipped && <p className="chip bg-yellow text-ink">🔄 Nova rodada: o ciclo anterior fechou!</p>}
      <div className="flex items-center gap-3">
        <Avatar p={step.giver} size="size-16" />
        <h2 className="game-text text-3xl" aria-live="polite">
          {flipped ? `${giver} tirou…` : `Vez de ${giver}!`}
        </h2>
      </div>
      <div className="w-full max-w-[330px]">
        <CardFlip
          flipped={flipped}
          burst={burst}
          onToggle={onFlip}
          label={flipped ? `Carta de ${nameOf(step.receiver)}` : `Carta de quem ${giver} tirou. Toque para revelar.`}
          back={<CardBack label={`Quem ${giver} tirou?`} />}
          front={<GameCard card={step.receiver} />}
        />
      </div>
      {flipped && (
        <motion.p
          role="status"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 1 }}
          className="game-text text-center text-3xl text-yellow"
        >
          {giver} tirou {nameOf(step.receiver)}! 🎉
        </motion.p>
      )}
    </>
  );
}
