"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { getThreads, sendMessage, type Threads } from "@/app/actions";
import type { Unread } from "@/lib/events";
import { sounds } from "@/lib/sound";
import { Badge } from "./Badge";

export function Chat({
  eventId,
  participantId,
  onUnread,
}: {
  eventId: string;
  participantId: string;
  onUnread?: (u: Unread) => void;
}) {
  const [threads, setThreads] = useState<Threads | null>(null);
  const [which, setWhich] = useState<"receiver" | "giver">("receiver");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    try {
      // loading a thread while looking at it marks it as read
      const t = await getThreads(eventId, participantId, which);
      setThreads(t);
      onUnread?.(t.unread);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [eventId, participantId, which, onUnread]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch + polling of server data
    refresh();
    const t = setInterval(refresh, 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  const list = which === "receiver" ? threads?.toReceiver : threads?.fromGiver;
  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, which must not become the cleanup.
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [list?.length]);

  return (
    <section className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white/10 p-1">
        {(
          [
            ["receiver", "Para quem eu tirei"],
            ["giver", "De quem me tirou"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={which === k}
            onClick={() => setWhich(k)}
            className={`relative min-h-12 rounded-xl px-2 text-sm font-bold ${which === k ? "bg-white text-ink" : "text-white"}`}
          >
            {label}
            {which !== k && (
              <Badge
                count={k === "receiver" ? (threads?.unread.toReceiver ?? 0) : (threads?.unread.fromGiver ?? 0)}
                one="recado novo" many="recados novos"
              />
            )}
          </button>
        ))}
      </div>
      <p className="text-sm text-on-bg-soft">
        {which === "receiver"
          ? "Pergunte o que quiser (ex.: tamanho da camiseta). A pessoa não saberá que é você."
          : "Recados do seu amigo secreto. Responda sem descobrir quem é!"}
      </p>
      <div className="panel flex max-h-[50dvh] min-h-48 flex-col gap-2 overflow-y-auto !p-3">
        {!threads && <p className="m-auto text-ink-soft">Carregando…</p>}
        {threads && list?.length === 0 && <p className="m-auto text-center text-ink-soft">Nenhum recado ainda.</p>}
        {list?.map((m) => (
          <div
            key={m.id}
            className={`max-w-[85%] rounded-2xl px-4 py-2 ${
              m.mine ? "self-end bg-accent text-accent-ink" : "self-start bg-surface-2 text-ink"
            }`}
          >
            <p className="text-xs font-bold opacity-70">
              {m.mine ? "Você" : which === "receiver" ? "Quem você tirou" : "Seu amigo secreto"}
            </p>
            <p className="whitespace-pre-line">{m.body}</p>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const body = text.trim();
          if (!body) return;
          start(async () => {
            setError(null);
            const res = await sendMessage(eventId, participantId, which, body);
            if (!res.ok) {
              sounds.error();
              return setError(res.error);
            }
            sounds.send();
            setText("");
            await refresh();
          });
        }}
      >
        <label htmlFor="chat-input" className="sr-only">
          Mensagem
        </label>
        <input
          id="chat-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          placeholder="Escreva um recado…"
          className="input flex-1"
        />
        <button type="submit" disabled={pending || !text.trim()} className="btn-primary">
          Enviar
        </button>
      </form>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 font-bold text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
