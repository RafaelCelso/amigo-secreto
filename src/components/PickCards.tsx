"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { pickCard } from "@/app/actions";
import { sounds } from "@/lib/sound";
import { MiniCardBack } from "./GameCard";

/**
 * Participants mode: a spread of face-down cards, one per person this participant can still get.
 * Tapping one picks it; the server decides who is behind it, so nobody can peek or choose on purpose.
 */
export function PickCards({
  eventId,
  participantId,
  count,
  onPicked,
}: {
  eventId: string;
  participantId: string;
  count: number;
  onPicked: () => void;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [chosen, setChosen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function choose(i: number) {
    if (chosen !== null) return;
    setChosen(i);
    setError(null);
    sounds.pick();
    start(async () => {
      const res = await pickCard(eventId, participantId);
      if (!res.ok) {
        sounds.error();
        setError(res.error);
        setChosen(null);
        return;
      }
      onPicked();
      router.refresh();
    });
  }

  const cols = count <= 4 ? "grid-cols-2" : count <= 9 ? "grid-cols-3" : "grid-cols-4";
  return (
    <div data-sound="none" className="flex w-full flex-col items-center gap-4">
      <p className="text-center text-lg font-bold text-white">
        {chosen === null ? "Escolha uma carta 👇" : "Embaralhando o destino…"}
      </p>
      <div className={`grid w-full max-w-[360px] gap-3 ${cols}`}>
        {Array.from({ length: count }, (_, i) => {
          const isChosen = chosen === i;
          const dimmed = chosen !== null && !isChosen;
          return (
            <motion.button
              key={i}
              type="button"
              disabled={chosen !== null || pending}
              onClick={() => choose(i)}
              aria-label={`Carta ${i + 1} de ${count}`}
              className="rounded-[14px] disabled:cursor-default"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 40, rotate: (i % 2 ? 1 : -1) * 12, scale: 0.6 }}
              animate={
                isChosen && !reduce
                  ? { opacity: 1, y: -10, rotate: 0, scale: 1.08 }
                  : { opacity: dimmed ? 0.35 : 1, y: 0, rotate: (i % 3) - 1, scale: dimmed ? 0.92 : 1 }
              }
              whileHover={chosen === null && !reduce ? { y: -8, rotate: 0, scale: 1.04 } : undefined}
              whileTap={chosen === null && !reduce ? { scale: 0.96 } : undefined}
              transition={{ type: "spring", stiffness: 260, damping: 20, delay: chosen === null ? i * 0.05 : 0 }}
            >
              <motion.div
                animate={isChosen && !reduce ? { rotateY: [0, 12, -12, 0] } : undefined}
                transition={{ duration: 0.8, repeat: Infinity }}
              >
                <MiniCardBack number={i + 1} />
              </motion.div>
            </motion.button>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="panel w-full text-center font-bold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
