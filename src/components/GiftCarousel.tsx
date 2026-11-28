"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { linkLabel } from "@/lib/wish";

export type Gift = { text: string; image: string | null; link: string | null; main?: boolean };

/** Swipeable list of gifts (photo, name, shop link); tapping a photo opens it full screen. */
export function GiftCarousel({ gifts }: { gifts: Gift[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [viewing, setViewing] = useState<number | null>(null);

  const go = (i: number) => {
    const el = track.current?.children[i] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  };

  // current slide = the one closest to the middle of the track
  const onScroll = () => {
    const t = track.current;
    if (!t) return;
    const mid = t.scrollLeft + t.clientWidth / 2;
    let best = 0;
    [...t.children].forEach((c, i) => {
      const el = c as HTMLElement;
      const d = Math.abs(el.offsetLeft + el.offsetWidth / 2 - mid);
      const bd = Math.abs((t.children[best] as HTMLElement).offsetLeft + (t.children[best] as HTMLElement).offsetWidth / 2 - mid);
      if (d < bd) best = i;
    });
    setIndex(best);
  };

  const many = gifts.length > 1;
  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <div
          ref={track}
          onScroll={onScroll}
          className="flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-[7.5%] pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-roledescription="carrossel"
          aria-label="Lista de presentes"
        >
          {gifts.map((g, i) => (
            <article
              key={i}
              aria-roledescription="slide"
              aria-label={`${i + 1} de ${gifts.length}`}
              className={`flex shrink-0 snap-center flex-col overflow-hidden rounded-2xl border-2 border-[#1b1530] bg-surface shadow-[0_3px_0_#1b1530] ${many ? "w-[85%]" : "w-full"}`}
            >
              {g.image ? (
                <button
                  type="button"
                  onClick={() => setViewing(i)}
                  aria-label={`Ver foto em tela cheia: ${g.text || "presente"}`}
                  className="relative grid aspect-square w-full place-items-center bg-white"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.image} alt={g.text || "Presente"} loading="lazy" className="size-full object-contain" />
                  <span
                    aria-hidden
                    className="absolute bottom-2 right-2 rounded-full border-2 border-[#1b1530] bg-white/90 px-2 py-0.5 text-sm font-bold"
                  >
                    ⛶ Ampliar
                  </span>
                </button>
              ) : (
                <div aria-hidden className="grid aspect-[2/1] w-full place-items-center bg-surface-2 text-6xl">
                  🎁
                </div>
              )}
              <div className="flex flex-1 flex-col gap-2 p-3">
                {g.main && (
                  <span className="self-start rounded-full bg-yellow px-2 py-0.5 text-xs font-extrabold uppercase tracking-wide text-ink">
                    ⭐ Presente que deseja
                  </span>
                )}
                <p className="font-bold leading-snug">{g.text || "Sem descrição"}</p>
                {g.link && (
                  <a
                    href={g.link}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="btn-accent mt-auto !min-h-11 truncate !text-base"
                  >
                    🔗 Ver em {linkLabel(g.link)} ↗
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
        {many && (
          <>
            <Arrow dir="prev" disabled={index === 0} onClick={() => go(index - 1)} />
            <Arrow dir="next" disabled={index === gifts.length - 1} onClick={() => go(index + 1)} />
          </>
        )}
      </div>
      {many && (
        <div className="flex justify-center gap-1.5" role="group" aria-label="Escolher presente">
          {gifts.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Presente ${i + 1}`}
              aria-current={i === index}
              onClick={() => go(i)}
              className={`h-2.5 rounded-full border border-[#1b1530] transition-all ${i === index ? "w-6 bg-yellow" : "w-2.5 bg-surface-2"}`}
            />
          ))}
        </div>
      )}
      {viewing !== null && (
        <Lightbox
          gifts={gifts}
          start={viewing}
          onClose={(last) => {
            setViewing(null);
            go(last);
          }}
        />
      )}
    </div>
  );
}

function Arrow({ dir, disabled, onClick }: { dir: "prev" | "next"; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={dir === "prev" ? "Presente anterior" : "Próximo presente"}
      disabled={disabled}
      onClick={onClick}
      className={`absolute top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full border-2 border-[#1b1530] bg-white text-xl font-bold shadow-[0_2px_0_#1b1530] transition-opacity disabled:pointer-events-none disabled:opacity-0 ${
        dir === "prev" ? "left-0" : "right-0"
      }`}
    >
      {dir === "prev" ? "‹" : "›"}
    </button>
  );
}

const noop = () => () => {};

/** Full-screen photo viewer (portal on <body>, so card/tab transforms don't trap it). */
function Lightbox({ gifts, start, onClose }: { gifts: Gift[]; start: number; onClose: (last: number) => void }) {
  const withPhoto = gifts.map((g, i) => ({ ...g, i })).filter((g) => g.image);
  const [pos, setPos] = useState(() => Math.max(0, withPhoto.findIndex((g) => g.i === start)));
  const [dir, setDir] = useState(0);
  const reduce = useReducedMotion();
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const touchX = useRef<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const g = withPhoto[pos];

  const step = useCallback(
    (d: number) => {
      setDir(d);
      setPos((p) => Math.min(withPhoto.length - 1, Math.max(0, p + d)));
    },
    [withPhoto.length],
  );
  const close = useCallback(() => onClose(withPhoto[pos]?.i ?? start), [onClose, withPhoto, pos, start]);

  useEffect(() => {
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, step]);

  if (!mounted || !g) return null;
  return createPortal(
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`Foto: ${g.text || "presente"}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-[60] flex flex-col bg-black/90 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && close()}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        touchX.current = null;
        if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
      }}
    >
      <div className="flex items-center gap-3 p-3 text-white">
        <p className="min-w-0 flex-1 truncate font-bold">
          {g.text || "Presente"}
          {withPhoto.length > 1 && (
            <span className="ml-2 font-semibold text-white/70">
              {pos + 1}/{withPhoto.length}
            </span>
          )}
        </p>
        <button
          ref={closeRef}
          type="button"
          onClick={close}
          aria-label="Fechar"
          className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-white/60 text-2xl"
        >
          ✕
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2" onClick={(e) => e.target === e.currentTarget && close()}>
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          { }
          <motion.img
            key={g.i}
            src={g.image!}
            alt={g.text || "Presente"}
            custom={dir}
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: dir * 60, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x: dir * -60, scale: 0.96 }}
            transition={{ duration: 0.22 }}
            className="max-h-full max-w-full rounded-xl bg-white object-contain"
          />
        </AnimatePresence>
        {withPhoto.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Foto anterior"
              disabled={pos === 0}
              onClick={() => step(-1)}
              className="absolute left-2 grid size-11 place-items-center rounded-full bg-white/90 text-2xl font-bold disabled:opacity-0"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Próxima foto"
              disabled={pos === withPhoto.length - 1}
              onClick={() => step(1)}
              className="absolute right-2 grid size-11 place-items-center rounded-full bg-white/90 text-2xl font-bold disabled:opacity-0"
            >
              ›
            </button>
          </>
        )}
      </div>
      {g.link && (
        <div className="p-3">
          <a
            href={g.link}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="btn-accent w-full !min-h-12"
          >
            🔗 Ver em {linkLabel(g.link)} ↗
          </a>
        </div>
      )}
    </motion.div>,
    document.body,
  );
}
