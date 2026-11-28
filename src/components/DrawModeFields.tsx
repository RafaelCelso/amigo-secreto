"use client";

import { useState } from "react";

export type DrawMode = "organizer" | "participants";

/** "Who draws?" radio: the organizer runs the draw, or each participant picks a face-down card. */
export function DrawModeFields({ defaultMode = "organizer", disabled = false }: { defaultMode?: DrawMode; disabled?: boolean }) {
  const [mode, setMode] = useState<DrawMode>(defaultMode);
  return (
    <fieldset className="flex flex-col gap-3" disabled={disabled}>
      <legend className="label mb-1.5">Quem faz o sorteio?</legend>
      {(
        [
          ["organizer", "🎲 O organizador", "Você aperta um botão e o app sorteia todo mundo de uma vez."],
          ["participants", "🃏 Os próprios participantes", "Cada um escolhe uma carta virada e descobre quem tirou."],
        ] as const
      ).map(([value, title, desc]) => (
        <label
          key={value}
          className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3 ${
            mode === value ? "border-accent bg-surface-2" : "border-slate-200"
          } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
        >
          <input
            type="radio"
            name="drawMode"
            value={value}
            checked={mode === value}
            onChange={() => setMode(value)}
            className="mt-1 size-5 accent-[#1286a0]"
          />
          <span>
            <span className="block font-bold">{title}</span>
            <span className="block text-sm text-ink-soft">{desc}</span>
          </span>
        </label>
      ))}
      {disabled && <p className="text-sm text-ink-soft">Para mudar, refaça o sorteio primeiro.</p>}
    </fieldset>
  );
}
