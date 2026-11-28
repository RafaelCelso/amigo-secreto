import type { CSSProperties, ReactNode } from "react";

export type CardInfo = {
  id: string;
  displayName: string;
  nickname: string | null;
  avatar: string | null;
  cardTitle: string | null;
  clothingSize: string | null;
  shoeSize: string | null;
  wish: string | null;
  priceRange: string | null;
  funFact: string | null;
};

// Rarity-style frames (generic card-game convention).
const PALETTES = [
  { rarity: "COMUM", frame: "linear-gradient(160deg,#e6edf5,#8fa3bd 55%,#5d7290)", inner: "#eef3f9", art: ["#cfe6ff", "#7fb6f0"], accent: "#ffc93c" },
  { rarity: "RARA", frame: "linear-gradient(160deg,#ffd27a,#f08a1c 55%,#b8560b)", inner: "#fff4e3", art: ["#ffe3ad", "#ffb347"], accent: "#7cd0ff" },
  { rarity: "ÉPICA", frame: "linear-gradient(160deg,#e3b3ff,#a13cf0 55%,#6a1aa8)", inner: "#f7ecff", art: ["#ecd2ff", "#c27cf5"], accent: "#ffc93c" },
  { rarity: "LENDÁRIA", frame: "linear-gradient(160deg,#fff3a0,#3fe0d0 35%,#ff7eb6 70%,#ffd23f)", inner: "#f0fffb", art: ["#c8fff5", "#7fe8da"], accent: "#ff7eb6" },
];

export function paletteFor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTES[h % PALETTES.length];
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

function Row({ icon, label, value, highlight }: { icon: string; label: string; value: ReactNode; highlight?: string }) {
  return (
    <div className="flex items-center gap-[2.4cqw] border-t border-black/10 px-[3.2cqw] py-[1.7cqw] first:border-t-0">
      <span aria-hidden className="grid size-[7.5cqw] shrink-0 place-items-center rounded-full bg-[#1b1530] text-[3.8cqw]">
        {icon}
      </span>
      <span className="w-[29cqw] shrink-0 whitespace-nowrap text-[3.4cqw] font-black tracking-wide text-[#1b1530]">{label}</span>
      <span
        className="ml-auto min-w-0 truncate rounded-full px-[2.6cqw] py-[0.4cqw] text-right text-[4.1cqw] font-extrabold text-[#1b1530]"
        style={highlight ? { background: highlight } : undefined}
      >
        {value}
      </span>
    </div>
  );
}

function Avatar({ card }: { card: CardInfo }) {
  return card.avatar ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={card.avatar}
      alt=""
      className="h-full max-h-full w-auto max-w-[70%] rotate-[-3deg] rounded-[22px] border-4 border-white object-cover shadow-lg"
    />
  ) : (
    <span className="grid aspect-square h-[90%] place-items-center rounded-full border-4 border-white bg-[#1b1530] game-text text-[14cqw] text-white shadow-lg">
      {initials(card.displayName)}
    </span>
  );
}

/**
 * The trading-card face that shows a participant and their "attributes".
 * With `onAvatarClick` (card editor), the photo becomes a button to pick a new one.
 */
export function GameCard({
  card,
  className = "",
  onAvatarClick,
}: {
  card: CardInfo;
  className?: string;
  onAvatarClick?: () => void;
}) {
  const p = paletteFor(card.id);
  const shortName = (card.nickname || card.displayName.split(" ")[0] || "?").toUpperCase();
  const artStyle: CSSProperties = {
    background: `radial-gradient(circle at 30% 20%, #ffffff 0 8%, transparent 9%),
      radial-gradient(circle at 75% 70%, ${p.art[0]} 0 22%, transparent 23%),
      conic-gradient(from 200deg at 60% 55%, ${p.art[0]}, ${p.art[1]}, ${p.art[0]}, ${p.art[1]}, ${p.art[0]})`,
  };
  const dash = <span className="text-black/35">—</span>;

  return (
    <div
      className={`@container relative aspect-[5/7.6] w-full select-none rounded-[26px] border-[3px] border-[#1b1530] p-[8px] shadow-[0_6px_0_#1b1530,0_18px_40px_rgba(0,0,0,0.45)] ${className}`}
      style={{ background: p.frame }}
    >
      <div className="flex h-full flex-col overflow-hidden rounded-[19px]" style={{ background: p.inner }}>
        <div className="relative h-[52%] shrink-0 overflow-hidden" style={artStyle}>
          <span className="absolute left-[3cqw] top-[3cqw] z-10 max-w-[80%] truncate rounded-lg border-2 border-[#1b1530] bg-white/95 px-[2.4cqw] py-[0.4cqw] text-[3.8cqw] font-black text-[#1b1530]">
            {card.cardTitle || "Amigo Secreto"}
          </span>
          {/* sparkles */}
          <span aria-hidden className="absolute left-[12%] top-[48%] text-2xl text-white drop-shadow">✦</span>
          <span aria-hidden className="absolute left-[20%] top-[65%] text-lg text-white/90">✦</span>
          <div className="absolute inset-x-0 bottom-[9.5cqw] top-[11cqw] flex items-center justify-center">
            {onAvatarClick ? (
              <button
                type="button"
                onClick={onAvatarClick}
                aria-label={card.avatar ? "Trocar foto de perfil" : "Adicionar foto de perfil"}
                className="group absolute inset-0 flex items-center justify-center rounded-[22px] outline-offset-4 focus-visible:outline-4 focus-visible:outline-white"
              >
                <Avatar card={card} />
                <span
                  aria-hidden
                  className="absolute right-[13cqw] top-0 flex items-center gap-[1cqw] rounded-full border-2 border-[#1b1530] bg-white px-[2.2cqw] py-[0.6cqw] text-[3.4cqw] font-black text-[#1b1530] shadow-[0_2px_0_#1b1530] transition-transform group-hover:scale-110 group-active:scale-95"
                >
                  📷 {card.avatar ? "Trocar" : "Foto"}
                </span>
              </button>
            ) : (
              <Avatar card={card} />
            )}
          </div>
        </div>
        <div className="relative z-10 -mt-[7cqw] flex items-end justify-between gap-2 px-[3cqw]">
          <span className="rounded-md border-2 border-[#1b1530] px-[1.6cqw] text-[3.1cqw] font-black tracking-widest text-white shadow-[0_2px_0_#1b1530]" style={{ background: p.frame }}>
            {p.rarity}
          </span>
          <span className="min-w-0 max-w-[75%] truncate rounded-xl border-[3px] border-[#1b1530] bg-white px-[3cqw] font-display text-[8.8cqw] leading-[1.25] text-[#1b1530] shadow-[0_4px_0_#1b1530]">
            {shortName}
          </span>
        </div>
        <div className="mx-[3cqw] mb-[1cqw] mt-[2.4cqw] flex-1 overflow-hidden rounded-xl bg-white/70">
          <Row icon="🎁" label="QUER GANHAR" value={card.wish || dash} highlight={card.wish ? p.accent : undefined} />
          <Row icon="👕" label="ROUPA" value={card.clothingSize || dash} />
          <Row icon="👟" label="CALÇADO" value={card.shoeSize || dash} />
          <Row icon="💰" label="FAIXA" value={card.priceRange || dash} />
          <Row icon="⭐" label="CURIOSIDADE" value={card.funFact || dash} />
        </div>
        <p className="truncate px-2 pb-[1.6cqw] text-center text-[2.8cqw] font-bold text-black/45">
          {card.displayName} · Amigo Secreto
        </p>
      </div>
    </div>
  );
}

export function CardBack({ label = "Toque para revelar" }: { label?: string }) {
  return (
    <div className="relative aspect-[5/7.6] w-full select-none rounded-[26px] border-[3px] border-[#1b1530] bg-[linear-gradient(160deg,#ffe066,#f5a417_55%,#b7790f)] p-[8px] shadow-[0_6px_0_#1b1530,0_18px_40px_rgba(0,0,0,0.45)]">
      <div
        className="flex h-full flex-col items-center justify-center gap-4 rounded-[18px] border-[3px] border-[#1b1530]"
        style={{
          background:
            "radial-gradient(circle at 50% 40%, #3d8bff 0 30%, transparent 60%), repeating-conic-gradient(from 0deg at 50% 40%, #1a4fa0 0 10deg, #0f3577 10deg 20deg)",
        }}
      >
        <span className="grid size-28 place-items-center rounded-full border-[6px] border-yellow bg-[#0b1724] game-text text-7xl text-yellow shadow-[0_0_40px_rgba(255,210,63,0.45)]">
          ?
        </span>
        <span className="game-text text-2xl tracking-wide text-white">AMIGO SECRETO</span>
        <span className="rounded-full bg-white/15 px-4 py-1 text-sm font-bold text-white">{label}</span>
      </div>
    </div>
  );
}

/** Small face-down card that scales with its width (for the card-picking grid). */
export function MiniCardBack({ number }: { number?: number }) {
  return (
    <div className="@container relative aspect-[5/7] w-full select-none rounded-[14px] border-[3px] border-[#1b1530] bg-[linear-gradient(160deg,#ffe066,#f5a417_55%,#b7790f)] p-[5px] shadow-[0_4px_0_#1b1530,0_10px_22px_rgba(0,0,0,0.4)]">
      <div
        className="flex h-full flex-col items-center justify-center gap-[6cqw] rounded-[9px] border-2 border-[#1b1530]"
        style={{
          background:
            "radial-gradient(circle at 50% 42%, #3d8bff 0 30%, transparent 62%), repeating-conic-gradient(from 0deg at 50% 42%, #1a4fa0 0 12deg, #0f3577 12deg 24deg)",
        }}
      >
        <span className="grid aspect-square w-[52%] place-items-center rounded-full border-[max(3px,4cqw)] border-yellow bg-[#0b1724] game-text text-[30cqw] leading-none text-yellow shadow-[0_0_18px_rgba(255,210,63,0.45)]">
          ?
        </span>
        {number !== undefined && (
          <span className="game-text text-[14cqw] leading-none text-white">{number}</span>
        )}
      </div>
    </div>
  );
}
