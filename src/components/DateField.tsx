"use client";

import { useState } from "react";

function toLocalInput(d: Date | null | undefined, kind: "date" | "datetime-local") {
  if (!d) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return kind === "date" ? date : `${date}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Date input that submits an ISO string in the user's own timezone (hidden field `name`). */
export function DateField({
  name,
  label,
  kind = "date",
  defaultValue,
  required,
}: {
  name: string;
  label: string;
  kind?: "date" | "datetime-local";
  defaultValue?: string | null;
  required?: boolean;
}) {
  const [value, setValue] = useState(() => toLocalInput(defaultValue ? new Date(defaultValue) : null, kind));
  const iso = value ? new Date(kind === "date" ? `${value}T12:00` : value).toISOString() : "";
  return (
    <label className="field">
      <span className="label">{label}</span>
      <input
        type={kind}
        value={value}
        required={required}
        onChange={(e) => setValue(e.target.value)}
        className="input"
      />
      <input type="hidden" name={name} value={iso} />
    </label>
  );
}
