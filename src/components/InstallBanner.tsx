"use client";

import { useState, useSyncExternalStore } from "react";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Win = Window & { __bip?: InstallPrompt | null; __installed?: boolean };
type Platform = "installed" | "ios" | "android" | "desktop";

const DISMISS_KEY = "install-banner-dismissed";
const DISMISS_DAYS = 7;

function subscribe(cb: () => void) {
  const mq = matchMedia("(display-mode: standalone)");
  mq.addEventListener("change", cb);
  addEventListener("bip", cb);
  return () => {
    mq.removeEventListener("change", cb);
    removeEventListener("bip", cb);
  };
}

function platform(): Platform {
  const w = window as Win;
  const standalone =
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    w.__installed === true;
  if (standalone) return "installed";
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

function dismissedRecently() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return !!at && Date.now() - at < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/** Top banner suggesting to install the app; hidden when it already runs installed. */
export function InstallBanner() {
  // on the server (and while hydrating) assume installed, so nothing renders until the browser is known
  const where = useSyncExternalStore(subscribe, platform, () => "installed" as Platform);
  const prompt = useSyncExternalStore(subscribe, () => (window as Win).__bip ?? null, () => null);
  const [hidden, setHidden] = useState(dismissedRecently);

  if (where === "installed" || hidden) return null;
  // desktop browsers that can't install (no prompt) get no banner
  if (where === "desktop" && !prompt) return null;

  const close = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // private mode: just hide for now
    }
  };

  const install = async () => {
    if (!prompt) return;
    (window as Win).__bip = null; // a prompt can only be shown once
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === "accepted") setHidden(true);
    else dispatchEvent(new Event("bip"));
  };

  return (
    <aside
      aria-label="Instalar o app"
      className="mb-4 flex items-center gap-3 rounded-2xl border-[3px] border-[#1b1530] bg-surface p-3 text-ink shadow-[0_3px_0_#1b1530]"
    >
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-yellow text-2xl">
        🎁
      </span>
      <span className="min-w-0 flex-1 text-sm leading-snug">
        <b className="block text-base">Instale o Amigo Secreto</b>
        {prompt ? (
          "Abra direto da tela inicial, como um aplicativo."
        ) : where === "ios" ? (
          <>
            Toque em <b>Compartilhar</b> <span aria-hidden>⬆️</span> e depois em <b>Adicionar à Tela de Início</b>.
          </>
        ) : (
          <>
            No menu do navegador <span aria-hidden>⋮</span>, toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.
          </>
        )}
      </span>
      {prompt && (
        <button type="button" onClick={install} className="btn-primary shrink-0 !min-h-11 !px-4 !text-base">
          Instalar
        </button>
      )}
      <button
        type="button"
        onClick={close}
        aria-label="Fechar aviso de instalação"
        className="grid size-11 shrink-0 place-items-center rounded-xl text-xl font-bold text-ink-soft"
      >
        ✕
      </button>
    </aside>
  );
}
