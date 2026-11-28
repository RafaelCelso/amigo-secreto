"use client";

import {
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "framer-motion";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { sounds } from "@/lib/sound";
import { glow } from "./Floating";

const SPIN = 1.5; // seconds of the reveal spin
const LAND = SPIN * 0.62; // when the card "lands" (burst + confetti)

/**
 * A 3D card that flips between back and front and tilts with a holographic shine under the finger.
 * Revealing spins it a few turns with a burst of light and confetti; `burst` changes on every reveal to replay them.
 */
export function CardFlip({
  front,
  back,
  flipped,
  burst = 0,
  onToggle,
  label,
}: {
  front: ReactNode;
  back: ReactNode;
  flipped: boolean;
  burst?: number;
  onToggle?: () => void;
  label: string;
}) {
  const reduce = useReducedMotion();
  const rx = useSpring(useMotionValue(0), { stiffness: 180, damping: 18 });
  const ry = useSpring(useMotionValue(0), { stiffness: 180, damping: 18 });
  const gx = useMotionValue(50);
  const gy = useMotionValue(50);
  const shine = useMotionTemplate`radial-gradient(circle at ${gx}% ${gy}%, rgba(255,255,255,0.55), rgba(255,255,255,0) 45%),
    linear-gradient(115deg, transparent 20%, rgba(255,0,170,0.18) 35%, rgba(0,255,230,0.18) 50%, rgba(255,230,0,0.18) 65%, transparent 80%)`;

  // Flip rotation, driven imperatively so a reveal can spin 2.5 turns and then rest at 180°.
  const rot = useMotionValue(flipped ? 180 : 0);
  const scale = useMotionValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!flipped) {
      sounds.flipBack();
      rot.set(rot.get() % 360); // e.g. 900° → 180°, so hiding is a single half-turn back (even mid-spin)
      const a = animate(rot, 0, { duration: 0.6, ease: [0.2, 0.8, 0.2, 1] });
      return () => a.stop();
    }
    if (reduce) {
      sounds.flip();
      const a = animate(rot, 180, { duration: 0.6 });
      return () => a.stop();
    }
    sounds.reveal(LAND);
    // 900° ≡ 180°: lands on the front after 2.5 turns
    const a = animate(rot, 900, { duration: SPIN, ease: [0.16, 1, 0.3, 1] });
    const s = animate(scale, [1, 0.82, 1.12, 1], { duration: SPIN, times: [0, 0.3, 0.65, 1] });
    return () => {
      a.stop();
      scale.set(1);
      s.stop();
    };
  }, [flipped, reduce, rot, scale]);

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    ry.set((px - 0.5) * 18);
    rx.set(-(py - 0.5) * 18);
    gx.set(px * 100);
    gy.set(py * 100);
  }
  function onLeave() {
    rx.set(0);
    ry.set(0);
    gx.set(50);
    gy.set(50);
  }

  const celebrate = burst > 0 && flipped && !reduce;

  return (
    // The whole card area is the control. Handlers live on this flat wrapper (clicks on the 3D faces bubble up here),
    // because browsers don't reliably hit-test 3D faces under a filter (the glow) or a tilted parent.
    <div
      role="button"
      tabIndex={0}
      data-sound="none"
      aria-label={label}
      aria-pressed={flipped}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToggle?.();
        }
      }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className="relative mx-auto w-full max-w-[330px] cursor-pointer rounded-[26px]"
    >
      {/* burst of light when the spin lands */}
      <motion.div
        key={`glow-${burst}`}
        className="[perspective:1200px]"
        initial={{ filter: glow(0, 0, 0, 0) }}
        animate={celebrate ? { filter: [glow(0, 0, 0, 0), glow(34, 1, 70, 0.95), glow(0, 0, 0, 0)] } : undefined}
        transition={{ duration: 1.2, times: [0, 0.25, 1], delay: LAND - 0.15, ease: "easeOut" }}
      >
        <motion.div style={{ rotateX: rx, rotateY: ry }} className="preserve-3d relative rounded-[26px]">
          <motion.div className="preserve-3d relative" style={{ rotateY: rot, scale }}>
            <div className="backface-hidden relative">
              {back}
              <motion.div
                aria-hidden
                className="pointer-events-none absolute inset-0 rounded-[26px] mix-blend-overlay"
                style={{ background: shine }}
              />
            </div>
            <div className="backface-hidden absolute inset-0 [transform:rotateY(180deg)]">
              {front}
              <motion.div
                aria-hidden
                className="pointer-events-none absolute inset-0 rounded-[26px] mix-blend-soft-light"
                style={{ background: shine }}
              />
              {/* light sweep across the front right after it lands */}
              {celebrate && (
                <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[26px]">
                  <motion.div
                    key={`sweep-${burst}`}
                    className="absolute inset-y-[-20%] w-[45%] bg-[linear-gradient(100deg,transparent,rgba(255,255,255,0.9),transparent)] mix-blend-overlay"
                    initial={{ x: "-160%", skewX: -18 }}
                    animate={{ x: "320%" }}
                    transition={{ duration: 0.9, ease: "easeInOut", delay: LAND }}
                  />
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      </motion.div>
      {celebrate && <Confetti key={`confetti-${burst}`} seed={burst} delay={LAND} />}
    </div>
  );
}

/* ------------------------------ Confetti ------------------------------ */

const COLORS = ["#ffd23f", "#ff5c8a", "#3ccf4e", "#2fa8ff", "#ffffff", "#a13cf0", "#ff8a1f"];

/** Small deterministic PRNG so the pieces are a pure function of the seed (stable across renders). */
function rng(seed: number) {
  let t = seed * 0x9e3779b9;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function Confetti({ seed, delay }: { seed: number; delay: number }) {
  // Unmount once every piece has fallen so nothing invisible lingers in the layout.
  const [done, setDone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDone(true), (delay + 3) * 1000);
    return () => clearTimeout(t);
  }, [delay]);
  const pieces = useMemo(() => {
    const rand = rng(seed);
    return Array.from({ length: 70 }, (_, i) => {
      const angle = rand() * Math.PI * 2;
      const power = 120 + rand() * 220;
      return {
        id: i,
        color: COLORS[Math.floor(rand() * COLORS.length)],
        w: 6 + rand() * 6,
        h: 10 + rand() * 8,
        round: rand() < 0.3,
        dx: Math.cos(angle) * power,
        dy: Math.sin(angle) * power * 0.8 - 90, // bias upwards, gravity pulls them down after
        fall: 260 + rand() * 220,
        spin: (rand() - 0.5) * 1080,
        dur: 1.6 + rand() * 0.9,
        d: rand() * 0.12,
      };
    });
  }, [seed]);

  if (done) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute left-1/2 top-[45%] z-20 size-0">
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          className="absolute block"
          style={{
            width: p.w,
            height: p.round ? p.w : p.h,
            background: p.color,
            borderRadius: p.round ? "999px" : "2px",
            marginLeft: -p.w / 2,
            marginTop: -p.h / 2,
          }}
          initial={{ x: 0, y: 0, opacity: 0, rotate: 0, scale: 0.4 }}
          animate={{
            x: [0, p.dx, p.dx * 1.15],
            y: [0, p.dy, p.dy + p.fall],
            opacity: [1, 1, 0],
            rotate: [0, p.spin * 0.5, p.spin],
            scale: [0.4, 1, 0.9],
          }}
          transition={{ duration: p.dur, times: [0, 0.3, 1], ease: ["easeOut", "easeIn"], delay: delay + p.d }}
        />
      ))}
    </div>
  );
}
