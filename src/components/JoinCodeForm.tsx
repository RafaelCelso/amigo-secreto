"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function JoinCodeForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const valid = /^[A-Z0-9]{6}$/.test(code);
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) router.push(`/entrar/${code}`);
      }}
    >
      <label className="sr-only" htmlFor="join-code">
        Código do sorteio
      </label>
      <input
        id="join-code"
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
        placeholder="CÓDIGO"
        autoCapitalize="characters"
        autoComplete="off"
        className="input !min-h-14 flex-1 text-center font-display !text-2xl font-black tracking-[0.3em]"
      />
      <button type="submit" disabled={!valid} className="btn-accent !min-h-14">
        Entrar
      </button>
    </form>
  );
}
