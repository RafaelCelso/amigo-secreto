/** Red notification bubble with a count (hidden when zero). Place inside a `relative` parent. */
export function Badge({ count, one, many }: { count: number; one: string; many: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-label={`${count} ${count === 1 ? one : many}`}
      className="pointer-events-none absolute -right-1.5 -top-2 z-10 grid h-6 min-w-6 animate-[badge-pop_0.35s_ease-out] place-items-center rounded-full border-2 border-[#1b1530] bg-danger px-1.5 text-xs font-extrabold leading-none text-white shadow-[0_2px_0_#1b1530]"
    >
      {count > 9 ? "9+" : count}
    </span>
  );
}
