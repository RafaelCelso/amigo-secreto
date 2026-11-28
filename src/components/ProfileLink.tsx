import Link from "next/link";
import { initials } from "./GameCard";

/** Header chip that opens the profile page (name, password, devices, sign out). */
/** `compact` (pages with a title): just the round initials, to leave room for the title. */
export function ProfileLink({ name, compact = false }: { name: string; compact?: boolean }) {
  const first = name.trim().split(/\s+/)[0] || "Perfil";
  return (
    <Link href="/perfil" aria-label="Meu perfil" className={`btn-ghost !min-h-11 !gap-2 !text-base ${compact ? "!px-1.5" : "!pl-1.5 !pr-3"}`}>
      <span
        aria-hidden
        className="grid size-8 place-items-center rounded-full border-2 border-[#1b1530] bg-[linear-gradient(160deg,#ffe066,#f5a417)] text-xs [-webkit-text-stroke:1.5px_#1b1530]"
      >
        {initials(name || "?") || "?"}
      </span>
      {!compact && <span className="max-w-[7rem] truncate">{first}</span>}
    </Link>
  );
}
