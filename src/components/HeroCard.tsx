"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
import { Floating, glow } from "./Floating";

/**
 * Landing card: spins in with a burst of light + light sweep, then keeps floating with a soft breathing glow.
 * With "reduce motion" on, it just fades in and stays still.
 */
export function HeroCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  const enter = reduce ? 0.3 : 1.3; // seconds of the entrance

  return (
    // one-time burst of light when the spin lands
    <motion.div
      className={className}
      initial={{ filter: glow(0, 0, 0, 0) }}
      animate={reduce ? undefined : { filter: [glow(0, 0, 0, 0), glow(28, 1, 60, 0.9), glow(0, 0, 0, 0)] }}
      transition={{ duration: 1.1, times: [0, 0.3, 1], delay: enter - 0.5, ease: "easeOut" }}
    >
      <Floating tilt={-6} delay={enter}>
        {/* entrance: spin around Y while growing */}
        <motion.div
          initial={reduce ? { opacity: 0 } : { opacity: 0, rotateY: -720, scale: 0.2, y: 60 }}
          animate={{ opacity: 1, rotateY: 0, scale: 1, y: 0 }}
          transition={{ duration: enter, ease: [0.16, 1, 0.3, 1] }}
          className="relative [transform-style:preserve-3d]"
        >
          {children}
          {/* light sweep across the card at the end of the spin, repeating now and then */}
          {!reduce && (
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[26px]">
              <motion.div
                className="absolute inset-y-[-20%] w-[45%] bg-[linear-gradient(100deg,transparent,rgba(255,255,255,0.85),transparent)] mix-blend-overlay"
                initial={{ x: "-160%", skewX: -18 }}
                animate={{ x: ["-160%", "320%"] }}
                transition={{ duration: 0.9, ease: "easeInOut", delay: enter - 0.35, repeat: Infinity, repeatDelay: 3.6 }}
              />
            </div>
          )}
        </motion.div>
      </Floating>
    </motion.div>
  );
}
