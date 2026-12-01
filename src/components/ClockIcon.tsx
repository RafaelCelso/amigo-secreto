/** Little clock whose hands keep turning ("ainda em andamento"). Still when the user prefers less motion. */
export function ClockIcon({ className = "" }: { className?: string }) {
  const hand = "[transform-origin:12px_12px] motion-reduce:!animate-none";
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={`inline-block size-[1.2em] shrink-0 align-[-0.22em] ${className}`}>
      <circle cx="12" cy="12" r="10.5" fill="#fff" stroke="#1b1530" strokeWidth="2.2" />
      <circle cx="12" cy="12" r="7.8" fill="none" stroke="var(--accent)" strokeWidth="1.2" strokeDasharray="0.1 4.01" strokeLinecap="round" />
      <g className={`animate-[spin_12s_linear_infinite] ${hand}`}>
        <line x1="12" y1="12" x2="12" y2="7.6" stroke="#1b1530" strokeWidth="2.4" strokeLinecap="round" />
      </g>
      <g className={`animate-[spin_2s_linear_infinite] ${hand}`}>
        <line x1="12" y1="12" x2="12" y2="5" stroke="var(--danger)" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <circle cx="12" cy="12" r="1.6" fill="#1b1530" />
    </svg>
  );
}
