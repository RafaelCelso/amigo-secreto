"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  getServerSettings,
  getSettings,
  setHidden,
  setSettings,
  sounds,
  subscribe,
  unlockAudio,
} from "@/lib/sound";

const CLICKABLE = 'button, a[href], [role="button"], [role="tab"], summary, select, label:has(input)';

/**
 * Floating sound menu (music / effects on-off) plus the global audio wiring:
 * - the first tap anywhere unlocks audio and starts the music (browsers block audio before a gesture);
 * - every click on a control plays a tap sound, unless it (or an ancestor) has data-sound="none"
 *   because it plays its own sound (cards, card picking…);
 * - music pauses while the app is in the background.
 */
export function SoundControls() {
  const s = useSyncExternalStore(subscribe, getSettings, getServerSettings);
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onGesture = () => unlockAudio();
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.(CLICKABLE);
      if (!el || el.closest('[data-sound="none"]')) return;
      if ((el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return;
      sounds.click();
    };
    const onVisibility = () => setHidden(document.hidden);
    window.addEventListener("pointerdown", onGesture, { capture: true });
    window.addEventListener("keydown", onGesture, { capture: true });
    window.addEventListener("click", onClick, { capture: true });
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pointerdown", onGesture, { capture: true });
      window.removeEventListener("keydown", onGesture, { capture: true });
      window.removeEventListener("click", onClick, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // close the menu when tapping outside it
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!panelRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open]);

  const anyOn = s.music || s.sfx;
  return (
    <div
      ref={panelRef}
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+14px)] right-3 z-40 flex flex-col items-end gap-2"
    >
      {open && (
        <div role="group" aria-label="Som" className="panel flex w-56 flex-col gap-2 !p-3">
          <Toggle label="🎵 Música" on={s.music} onChange={(v) => setSettings({ music: v })} />
          <Toggle label="🔊 Efeitos" on={s.sfx} onChange={(v) => setSettings({ sfx: v })} />
        </div>
      )}
      <button
        type="button"
        aria-label="Configurar som"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="btn-accent !min-h-12 !w-12 !rounded-full !px-0 !text-xl"
      >
        <span aria-hidden>{anyOn ? "🔊" : "🔇"}</span>
      </button>
    </div>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 font-bold text-ink"
    >
      {label}
      <span
        aria-hidden
        className={`relative h-7 w-12 shrink-0 rounded-full border-2 border-[#1b1530] transition-colors ${on ? "bg-ok" : "bg-slate-300"}`}
      >
        <span
          className={`absolute top-0.5 size-5 rounded-full border-2 border-[#1b1530] bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`}
        />
      </span>
    </button>
  );
}
