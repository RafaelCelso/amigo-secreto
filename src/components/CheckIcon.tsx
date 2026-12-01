/** Round green check (replaces the square ✅ emoji). Sized to the surrounding text. */
export function CheckIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={`inline-block size-[1.15em] shrink-0 align-[-0.2em] ${className}`}
    >
      <circle cx="12" cy="12" r="11" fill="var(--ok)" stroke="#1b1530" strokeWidth="2" />
      <path
        d="M7 12.5l3.2 3.2L17 9"
        fill="none"
        stroke="#fff"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
