"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

export const glow = (blur: number, alpha: number, blur2: number, alpha2: number) =>
  `drop-shadow(0px 0px ${blur}px rgba(255,214,80,${alpha})) drop-shadow(0px 0px ${blur2}px rgba(124,208,255,${alpha2}))`;

/**
 * Keeps a card gently floating with a breathing golden/blue glow around its shape.
 * The glow is a drop-shadow filter on a wrapper outside any 3D context, so it never flattens a spin/flip inside.
 * `tilt` is the resting rotation in degrees; `delay` lets an entrance animation finish first.
 */
export function Floating({
  children,
  className = "",
  tilt = 0,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  tilt?: number;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={`relative [perspective:1000px] ${className}`}
      initial={{ filter: glow(0, 0, 0, 0) }}
      animate={{
        filter: reduce
          ? glow(14, 0.6, 30, 0.3)
          : [glow(12, 0.55, 28, 0.3), glow(22, 0.85, 44, 0.45), glow(12, 0.55, 28, 0.3)],
      }}
      transition={reduce ? { duration: 0.3 } : { duration: 4.5, ease: "easeInOut", repeat: Infinity, delay: delay * 0.8 }}
    >
      <motion.div
        animate={reduce ? undefined : { y: [0, -12, 0], rotateZ: [tilt, tilt + 2, tilt], rotateY: [0, 6, 0] }}
        transition={{ duration: 4.5, ease: "easeInOut", repeat: Infinity, delay }}
        style={{ rotateZ: tilt }}
        className="[transform-style:preserve-3d]"
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
