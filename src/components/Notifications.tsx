"use client";

import { useEffect, useState } from "react";
import { loading } from "@/lib/loading";
import { disablePush, enablePush, pushStatus, type PushStatus } from "@/lib/pushClient";
import { sounds } from "@/lib/sound";
import { toast } from "@/lib/toast";

function usePushStatus() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    pushStatus()
      .then((s) => live && setStatus(s))
      .catch(() => live && setStatus("unsupported"));
    return () => {
      live = false;
    };
  }, [version]);
  return [status, () => setVersion((v) => v + 1)] as const;
}

const WHAT = ["🎲 quando o sorteio sair", "💌 quando chegar um recado anônimo", "⏰ dias antes da troca, se ainda não comprou o presente"];

/** Profile section: turn push notifications on/off for this device. */
export function NotificationSettings({ publicKey }: { publicKey: string | null }) {
  const [status, reload] = usePushStatus();
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    if (status === "on") {
      await disablePush();
      toast.success("Notificações desativadas neste aparelho.");
    } else {
      const err = await enablePush(publicKey);
      if (err) toast.error(err);
      else {
        sounds.success();
        toast.success("Notificações ativadas! 🔔");
      }
    }
    setBusy(false);
    reload();
  }

  return (
    <section className="panel flex flex-col gap-3">
      <h2 className="game-text text-2xl">Notificações</h2>
      <p className="-mt-1 text-sm text-ink-soft">Receba um aviso no celular:</p>
      <ul className="flex flex-col gap-1 font-semibold">
        {WHAT.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
      <p className="rounded-xl bg-surface-2 p-3 font-bold">
        {status === null
          ? "Verificando…"
          : status === "on"
            ? "🔔 Ativadas neste aparelho."
            : status === "denied"
              ? "🔕 Bloqueadas neste navegador. Para liberar, abra as configurações do site (o cadeado ao lado do endereço) e permita as notificações."
              : status === "needs-install"
                ? "📲 No iPhone, primeiro instale o app: toque em Compartilhar ⬆️ e depois em Adicionar à Tela de Início. Depois abra pelo ícone e ative aqui."
                : status === "unsupported"
                  ? "Este navegador não recebe notificações."
                  : "🔕 Desativadas neste aparelho."}
      </p>
      {(status === "on" || status === "off") && (
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          {...loading(busy)}
          className={status === "on" ? "btn-neutral w-full" : "btn-primary w-full"}
        >
          {status === "on" ? "Desativar neste aparelho" : "🔔 Ativar notificações"}
        </button>
      )}
    </section>
  );
}

const DISMISS_KEY = "push-prompt-dismissed";

/** Small nudge on the home page, only while notifications are still undecided on this device. */
export function NotificationPrompt({ publicKey }: { publicKey: string | null }) {
  const [status, reload] = usePushStatus();
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(() => {
    try {
      return typeof window !== "undefined" && !!localStorage.getItem(DISMISS_KEY);
    } catch {
      return false;
    }
  });

  if (!publicKey || status !== "off" || hidden) return null;

  const close = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // private mode: just hide for now
    }
  };

  return (
    <aside aria-label="Ativar notificações" className="panel flex items-center gap-3 !p-3">
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-yellow text-2xl">
        🔔
      </span>
      <p className="min-w-0 flex-1 text-sm font-semibold leading-snug">
        <b className="block text-base">Quer ser avisado?</b>
        Quando o sorteio sair, chegar recado ou a troca estiver perto.
      </p>
      <button
        type="button"
        disabled={busy}
        {...loading(busy)}
        onClick={async () => {
          setBusy(true);
          const err = await enablePush(publicKey);
          setBusy(false);
          if (err) toast.error(err);
          else {
            sounds.success();
            toast.success("Notificações ativadas! 🔔");
          }
          reload();
        }}
        className="btn-primary shrink-0 !min-h-11 !px-4 !text-base"
      >
        Ativar
      </button>
      <button
        type="button"
        onClick={close}
        aria-label="Agora não"
        className="grid size-9 shrink-0 place-items-center rounded-xl text-lg font-bold text-ink-soft"
      >
        ✕
      </button>
    </aside>
  );
}
