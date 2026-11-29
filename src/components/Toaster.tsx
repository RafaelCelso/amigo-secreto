"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useSyncExternalStore } from "react";
import { dismissToast, toastStore, type ToastKind } from "@/lib/toast";

const STYLE: Record<ToastKind, { icon: string; badge: string; bar: string }> = {
  success: { icon: "✓", badge: "bg-ok text-white", bar: "bg-ok" },
  error: { icon: "!", badge: "bg-danger text-white", bar: "bg-danger" },
  info: { icon: "i", badge: "bg-accent text-white", bar: "bg-accent" },
};

/** Feedback toasts in the top-right corner (fed by `toast.*` from "@/lib/toast"). */
export function Toaster() {
  const toasts = useSyncExternalStore(toastStore.subscribe, toastStore.get, toastStore.getServer);
  const reduce = useReducedMotion();

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-3 top-[calc(env(safe-area-inset-top)+12px)] z-[70] flex w-[min(360px,calc(100vw-24px))] flex-col items-end gap-2"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const s = STYLE[t.kind];
          return (
            <motion.div
              key={t.id}
              layout={!reduce}
              role={t.kind === "error" ? "alert" : "status"}
              initial={reduce ? { opacity: 0 } : { opacity: 0, x: 60, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, x: 60, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              className="pointer-events-auto relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border-[3px] border-[#1b1530] bg-surface py-2.5 pl-4 pr-1.5 text-ink shadow-[0_4px_0_#1b1530,0_10px_24px_rgba(10,20,60,0.35)]"
            >
              <span aria-hidden className={`absolute inset-y-0 left-0 w-1.5 ${s.bar}`} />
              <span
                aria-hidden
                className={`grid size-7 shrink-0 place-items-center rounded-full border-2 border-[#1b1530] text-sm font-black ${s.badge}`}
              >
                {s.icon}
              </span>
              <p className="min-w-0 flex-1 font-bold leading-snug">{t.text}</p>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                aria-label="Fechar aviso"
                className="grid size-9 shrink-0 place-items-center rounded-xl text-lg font-bold text-ink-soft"
              >
                ✕
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
