"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { updateCard } from "@/app/actions";
import type { CardData } from "@/lib/events";
import { GameCard } from "./GameCard";

async function resizeImage(file: File, size = 320): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const webp = canvas.toDataURL("image/webp", 0.82);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.82);
}

const PRICE_OPTIONS = ["Até R$ 50", "Até R$ 100", "Até R$ 200", "Algo feito à mão", "Qualquer valor"];

export function CardEditor({ card }: { card: CardData }) {
  const router = useRouter();
  const [form, setForm] = useState(card);
  const [items, setItems] = useState<string[]>(card.wishItems.length ? card.wishItems : [""]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (k: keyof CardData) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  function save() {
    start(async () => {
      setMsg(null);
      const res = await updateCard(card.id, {
        displayName: form.displayName,
        nickname: form.nickname ?? "",
        cardTitle: form.cardTitle ?? "",
        clothingSize: form.clothingSize ?? "",
        shoeSize: form.shoeSize ?? "",
        wish: form.wish ?? "",
        priceRange: form.priceRange ?? "",
        funFact: form.funFact ?? "",
        notes: form.notes ?? "",
        wishItems: items,
        avatar: form.avatar !== card.avatar ? form.avatar : undefined,
      });
      setMsg(res.ok ? { ok: true, text: "Carta salva! ✨" } : { ok: false, text: res.error });
      if (res.ok) router.refresh();
    });
  }

  const text = (k: keyof CardData, label: string, placeholder = "", max = 60) => (
    <label className="field">
      <span className="label">{label}</span>
      <input value={(form[k] as string) ?? ""} onChange={set(k)} maxLength={max} placeholder={placeholder} className="input" />
    </label>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="mx-auto w-full max-w-[280px]">
        <GameCard card={{ ...form, wishItems: items } as CardData} />
      </div>
      <p className="text-center text-on-bg-soft">É assim que quem te tirar vai ver a sua carta.</p>

      <div className="panel flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => fileRef.current?.click()} className="btn-accent flex-1">
            📷 {form.avatar ? "Trocar foto" : "Adicionar foto"}
          </button>
          {form.avatar && (
            <button type="button" onClick={() => setForm((f) => ({ ...f, avatar: null }))} className="btn-neutral">
              Remover
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              try {
                const avatar = await resizeImage(file);
                setForm((f) => ({ ...f, avatar }));
              } catch {
                setMsg({ ok: false, text: "Não consegui ler essa imagem." });
              }
              e.target.value = "";
            }}
          />
        </div>
        {text("displayName", "Nome")}
        {text("nickname", "Apelido (aparece grande na carta)", "Ex.: Vovó", 20)}
        {text("cardTitle", "Título da carta", "Ex.: Rei do churrasco", 40)}
        <div className="grid grid-cols-2 gap-3">
          {text("clothingSize", "Roupa", "Ex.: M / 42", 20)}
          {text("shoeSize", "Calçado", "Ex.: 38", 20)}
        </div>
        {text("wish", "Presente que deseja", "Ex.: Livro de receitas", 140)}
        <label className="field">
          <span className="label">Faixa de preço</span>
          <input value={form.priceRange ?? ""} onChange={set("priceRange")} list="price-options" maxLength={40} className="input" />
          <datalist id="price-options">
            {PRICE_OPTIONS.map((o) => (
              <option key={o} value={o} />
            ))}
          </datalist>
        </label>
        {text("funFact", "Curiosidade sobre você", "Ex.: Faz o melhor pudim", 140)}

        <fieldset className="flex flex-col gap-2">
          <legend className="label mb-1.5">Outras ideias de presente</legend>
          {items.map((it, i) => (
            <div key={i} className="flex gap-2">
              <input
                value={it}
                maxLength={100}
                onChange={(e) => setItems((arr) => arr.map((x, j) => (j === i ? e.target.value : x)))}
                className="input"
                placeholder={`Ideia ${i + 1}`}
                aria-label={`Ideia de presente ${i + 1}`}
              />
              <button
                type="button"
                aria-label="Remover ideia"
                onClick={() => setItems((arr) => (arr.length > 1 ? arr.filter((_, j) => j !== i) : [""]))}
                className="min-h-12 shrink-0 rounded-xl border-2 border-slate-300 px-3 text-xl"
              >
                ×
              </button>
            </div>
          ))}
          {items.length < 8 && (
            <button type="button" onClick={() => setItems((a) => [...a, ""])} className="self-start font-bold text-accent-ink underline">
              ＋ Adicionar ideia
            </button>
          )}
        </fieldset>

        <label className="field">
          <span className="label">Observações</span>
          <textarea
            value={form.notes ?? ""}
            onChange={set("notes")}
            maxLength={300}
            rows={3}
            className="input !py-3"
            placeholder="Ex.: não precisa ser caro, vale algo feito à mão"
          />
        </label>
        {msg && (
          <p role="status" className={`rounded-xl px-4 py-3 font-bold ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-danger"}`}>
            {msg.text}
          </p>
        )}
        <button type="button" onClick={save} disabled={pending} className="btn-primary w-full !min-h-14">
          {pending ? "Salvando…" : "Salvar carta"}
        </button>
      </div>
    </div>
  );
}
