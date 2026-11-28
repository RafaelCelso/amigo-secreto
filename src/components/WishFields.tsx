"use client";

import { useEffect, useRef, useState } from "react";
import { fetchLinkImage, uploadWishImage } from "@/app/actions";
import { resizeImage, WISH_IMAGE_SIZE } from "@/lib/resizeImage";
import { MAX_LINK_CHARS, safeLink, type WishItem } from "@/lib/wish";

/** Whether a typed link is filled in but not usable. */
export const badLink = (link: string | null) => !!link?.trim() && !safeLink(link);

/**
 * One gift (text + photo + product link). When a valid link is entered and there is no photo,
 * the product photo is fetched from the link automatically.
 */
export function WishFields({
  participantId,
  value,
  onChange,
  onBusy,
  label,
  placeholder,
  maxText = 100,
  onRemove,
}: {
  participantId: string;
  value: WishItem;
  onChange: (patch: Partial<WishItem>) => void;
  /** reports uploads in progress, so the form can wait before saving */
  onBusy: (busy: boolean) => void;
  label: string;
  placeholder: string;
  maxText?: number;
  onRemove?: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<null | "photo" | "link">(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  // photo that came from the link: replaced if the link changes (a photo the user picked never is)
  const autoImage = useRef<{ link: string; image: string } | null>(null);
  const lastTried = useRef<string | null>(null);
  const invalid = badLink(value.link);

  async function run(kind: "photo" | "link", job: () => Promise<void>) {
    setBusy(kind);
    onBusy(true);
    setNote(null);
    try {
      await job();
    } finally {
      setBusy(null);
      onBusy(false);
    }
  }

  async function store(blob: Blob) {
    const res = await uploadWishImage(participantId, await resizeImage(blob, WISH_IMAGE_SIZE));
    if (!res.ok) throw new Error(res.error);
    return res.path;
  }

  const pickPhoto = (file: File) =>
    run("photo", async () => {
      try {
        const image = await store(file);
        autoImage.current = null;
        onChange({ image });
      } catch (e) {
        setNote({ ok: false, text: (e as Error).message || "Não consegui ler essa imagem." });
      }
    });

  function photoFromLink() {
    const href = safeLink(value.link);
    if (!href || busy || href === lastTried.current) return;
    const auto = autoImage.current;
    if (value.image && !(auto && auto.image === value.image)) return; // keep the user's own photo
    lastTried.current = href;
    void run("link", async () => {
      try {
        const res = await fetchLinkImage(participantId, href);
        if (!res.ok) {
          setNote({ ok: false, text: res.error });
          return;
        }
        const image = await store(await (await fetch(res.dataUrl)).blob());
        autoImage.current = { link: href, image };
        onChange({ image, link: href });
        setNote({ ok: true, text: "Foto do produto encontrada pelo link ✨" });
      } catch {
        setNote({ ok: false, text: "Não consegui pegar a foto desse link. Você pode adicionar uma manualmente." });
      }
    });
  }

  // also look the photo up shortly after a link is typed/pasted (blur may never come on mobile)
  const fromLink = useRef(photoFromLink);
  useEffect(() => {
    fromLink.current = photoFromLink;
  });
  useEffect(() => {
    if (!safeLink(value.link)) return;
    const t = setTimeout(() => fromLink.current(), 900);
    return () => clearTimeout(t);
  }, [value.link]);

  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-surface-2 p-2">
      <div className="flex gap-2">
        <input
          value={value.text}
          maxLength={maxText}
          onChange={(e) => onChange({ text: e.target.value })}
          className="input"
          placeholder={placeholder}
          aria-label={label}
        />
        <button
          type="button"
          aria-label={value.image ? `Trocar foto: ${label}` : `Adicionar foto: ${label}`}
          disabled={busy !== null}
          onClick={() => fileRef.current?.click()}
          className="min-h-12 shrink-0 rounded-xl border-2 border-slate-300 bg-surface px-3 text-xl disabled:opacity-50"
        >
          {busy === "photo" ? "⏳" : "📷"}
        </button>
        {onRemove && (
          <button
            type="button"
            aria-label={`Remover: ${label}`}
            onClick={onRemove}
            className="min-h-12 shrink-0 rounded-xl border-2 border-slate-300 bg-surface px-3 text-xl"
          >
            ×
          </button>
        )}
      </div>
      <label className="flex flex-col gap-1">
        <span className="sr-only">Link do produto: {label}</span>
        <span className="relative">
          <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
            🔗
          </span>
          <input
            type="url"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={value.link ?? ""}
            maxLength={MAX_LINK_CHARS}
            onChange={(e) => onChange({ link: e.target.value })}
            onBlur={photoFromLink}
            className={`input !pl-10 ${invalid ? "!border-danger" : ""}`}
            placeholder="Link do produto (opcional)"
            aria-invalid={invalid}
          />
        </span>
        {invalid && <span className="text-sm font-bold text-danger">Link inválido. Ex.: https://loja.com/produto</span>}
      </label>
      {busy === "link" && (
        <p role="status" className="text-sm font-bold text-ink-soft">
          ⏳ Buscando a foto do produto…
        </p>
      )}
      {note && (
        <p role="status" className={`text-sm font-bold ${note.ok ? "text-green-800" : "text-danger"}`}>
          {note.text}
        </p>
      )}
      {value.image && (
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value.image} alt={`Foto: ${label}`} className="h-24 w-24 rounded-xl border-2 border-[#1b1530] bg-white object-contain" />
          <button
            type="button"
            onClick={() => {
              autoImage.current = null;
              onChange({ image: null });
            }}
            className="btn-neutral"
          >
            Remover foto
          </button>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void pickPhoto(file);
        }}
      />
    </div>
  );
}
