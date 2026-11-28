"use client";

import { useState } from "react";
import { DateField } from "./DateField";

export function RevealFields({
  defaultMode = "immediate",
  defaultAt,
}: {
  defaultMode?: "immediate" | "scheduled";
  defaultAt?: string | null;
}) {
  const [mode, setMode] = useState(defaultMode);
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="label mb-1.5">Quando revelar quem cada um tirou?</legend>
      {(
        [
          ["immediate", "Logo após o sorteio", "Cada um já pode ver sua carta."],
          ["scheduled", "Em uma data e hora", "As cartas ficam viradas até o momento escolhido."],
        ] as const
      ).map(([value, title, desc]) => (
        <label
          key={value}
          className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3 ${
            mode === value ? "border-accent bg-surface-2" : "border-slate-200"
          }`}
        >
          <input
            type="radio"
            name="revealMode"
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
      {mode === "scheduled" && (
        <DateField name="revealAt" label="Revelar em" kind="datetime-local" defaultValue={defaultAt} required />
      )}
    </fieldset>
  );
}
