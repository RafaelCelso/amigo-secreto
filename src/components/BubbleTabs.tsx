"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useId, type ReactNode } from "react";

export type TabItem<K extends string> = { key: K; icon: string; label: string; extra?: ReactNode };

// A soft, slightly bouncy spring: the bubble "jelly-slides" to the new tab.
const BUBBLE = { type: "spring", stiffness: 420, damping: 30, mass: 0.9 } as const;

const ACTIVE_BUBBLE =
  "border-2 border-[#1b1530] bg-[linear-gradient(180deg,#ffe066,#ffc93c_55%,#f5a417)] shadow-[inset_0_2px_0_rgba(255,255,255,0.55),0_3px_0_#1b1530]";

const VARIANTS = {
  /** on the blue page background */
  dark: {
    list: "border-2 border-[#1b1530]/60 bg-[#0b2a5e]/55 shadow-[inset_0_2px_6px_rgba(0,0,0,0.35)]",
    idle: "text-on-bg-soft hover:text-white",
  },
  /** inside a light panel */
  light: {
    list: "border-2 border-[#1b1530]/25 bg-surface-2 shadow-[inset_0_2px_4px_rgba(0,0,0,0.12)]",
    idle: "text-ink-soft hover:text-ink",
  },
};

/**
 * Segmented tabs whose highlight is a single "bubble" that glides (with a little squash) from
 * the old tab to the new one. Use with <TabPanel> to fade the content in.
 */
export function BubbleTabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
  variant = "dark",
}: {
  tabs: TabItem<K>[];
  value: K;
  onChange: (k: K) => void;
  label: string;
  variant?: keyof typeof VARIANTS;
}) {
  const id = useId();
  const reduce = useReducedMotion();
  const v = VARIANTS[variant];
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`grid gap-1.5 rounded-2xl p-1.5 ${v.list}`}
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map(({ key, icon, label: text, extra }) => {
        const active = value === key;
        return (
          <button
            key={key}
            role="tab"
            type="button"
            id={`${id}-tab-${key}`}
            aria-selected={active}
            onClick={() => onChange(key)}
            className={`relative flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-sm leading-tight transition-colors duration-200 [overflow-wrap:normal] min-[400px]:flex-row min-[400px]:gap-1.5 min-[400px]:text-[15px] ${
              active ? "font-bold text-ink" : `font-semibold ${v.idle}`
            }`}
          >
            {active && (
              <motion.span
                aria-hidden
                layoutId={`bubble-${id}`}
                transition={reduce ? { duration: 0 } : BUBBLE}
                className={`absolute inset-0 rounded-xl ${ACTIVE_BUBBLE}`}
              />
            )}
            <span aria-hidden className="relative text-base">
              {icon}
            </span>
            <span className="relative">{text}</span>
            {extra}
          </button>
        );
      })}
    </div>
  );
}

/** Content of the active tab, fading/sliding in when it changes. */
export function TabPanel({ tabKey, children, className = "" }: { tabKey: string; children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={tabKey}
        role="tabpanel"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
