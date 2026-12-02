import { CheckIcon } from "./CheckIcon";
import { initials, paletteFor } from "./GameCard";

export type ParticipantSummary = {
  id: string;
  displayName: string;
  nickname: string | null;
  avatar: string | null;
  isMe: boolean;
  isDependent: boolean;
  /** "Já tirou" (picked a card) or "Já viu a carta" (flipped it) — never which card */
  mark: string | null;
};

/** Collapsible "who's in" list for everyone in the event (names only: never who drew whom). */
export function ParticipantList({ people }: { people: ParticipantSummary[] }) {
  return (
    <details className="panel group !p-0 [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex min-h-14 list-none items-center gap-3 px-4 py-2">
        <span aria-hidden className="text-2xl">
          👥
        </span>
        <span className="flex-1 font-display text-xl">Participantes ({people.length})</span>
        {/* stacked mini avatars as a preview while closed */}
        <span aria-hidden className="flex -space-x-2 group-open:hidden">
          {people.slice(0, 4).map((p) => (
            <Avatar key={p.id} p={p} size="size-8 text-xs" />
          ))}
        </span>
        <span aria-hidden className="text-lg text-ink-soft transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <ul className="grid grid-cols-1 gap-2 px-3 pb-3 min-[400px]:grid-cols-2">
        {people.map((p) => (
          <li key={p.id} className="flex min-w-0 items-center gap-3 rounded-2xl bg-surface-2 p-2 pr-3">
            <Avatar p={p} size="size-11 text-base" />
            <span className="min-w-0">
              <span className="block truncate font-bold">
                {p.displayName}
                {p.isMe && <span className="font-semibold text-ink-soft"> (você)</span>}
              </span>
              {(p.nickname || p.isDependent) && (
                <span className="block truncate text-sm text-ink-soft">
                  {p.nickname}
                  {p.nickname && p.isDependent && " · "}
                  {p.isDependent && "sem celular"}
                </span>
              )}
              {p.mark && (
                <span className="mt-0.5 flex items-center gap-1 text-sm font-bold text-green-700">
                  <CheckIcon /> {p.mark}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Round photo (or initials) framed in the person's card colors. */
export function Avatar({ p, size }: { p: Pick<ParticipantSummary, "id" | "displayName" | "avatar">; size: string }) {
  const pal = paletteFor(p.id);
  return p.avatar ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={p.avatar}
      alt=""
      className={`${size} shrink-0 rounded-full border-2 border-[#1b1530] object-cover`}
      style={{ boxShadow: `0 0 0 2px ${pal.accent}` }}
    />
  ) : (
    <span
      className={`${size} grid shrink-0 place-items-center rounded-full border-2 border-[#1b1530] font-display text-white`}
      style={{ background: pal.frame }}
    >
      <span className="game-text">{initials(p.displayName)}</span>
    </span>
  );
}
