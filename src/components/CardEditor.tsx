"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { updateCard } from "@/app/actions";
import type { CardData } from "@/lib/events";
import { resizeImage } from "@/lib/resizeImage";
import { MAX_WISH_ITEMS, safeLink, type WishItem } from "@/lib/wish";
import { BubbleTabs, TabPanel, type TabItem } from "./BubbleTabs";
import { GameCard } from "./GameCard";
import { badLink, WishFields } from "./WishFields";

const EMPTY: WishItem = { text: "", image: null, link: null };

const PRICE_OPTIONS = ["Até R$ 50", "Até R$ 100", "Até R$ 200", "Algo feito à mão", "Qualquer valor"];

type Section = "perfil" | "presente" | "ideias" | "notas";

const SECTIONS: TabItem<Section>[] = [
  { key: "perfil", icon: "👤", label: "Perfil" },
  { key: "presente", icon: "🎁", label: "Presente" },
  { key: "ideias", icon: "💡", label: "Ideias" },
  { key: "notas", icon: "📝", label: "Notas" },
];

export function CardEditor({ card }: { card: CardData }) {
  const router = useRouter();
  const [form, setForm] = useState(card);
  const [items, setItems] = useState<WishItem[]>(card.wishItems.length ? card.wishItems : [EMPTY]);
  const [section, setSection] = useState<Section>("perfil");
  const [busy, setBusy] = useState(0);
  const onBusy = (b: boolean) => setBusy((n) => Math.max(0, n + (b ? 1 : -1)));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  // avatar as last saved, so saving twice doesn't upload the same photo again
  const savedAvatar = useRef(card.avatar);

  const set = (k: keyof CardData) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const setItem = (i: number, patch: Partial<WishItem>) =>
    setItems((arr) => arr.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const mainWish: WishItem = { text: form.wish ?? "", image: form.wishImage, link: form.wishLink };
  const setMainWish = (patch: Partial<WishItem>) =>
    setForm((f) => ({
      ...f,
      ...("text" in patch && { wish: patch.text ?? "" }),
      ...("image" in patch && { wishImage: patch.image ?? null }),
      ...("link" in patch && { wishLink: patch.link ?? null }),
    }));

  function save() {
    if (badLink(form.wishLink)) {
      setSection("presente");
      setMsg({ ok: false, text: "Confira o link do presente: use o endereço completo do produto." });
      return;
    }
    if (items.some((it) => badLink(it.link))) {
      setSection("ideias");
      setMsg({ ok: false, text: "Confira os links das ideias: use o endereço completo do produto." });
      return;
    }
    start(async () => {
      setMsg(null);
      const res = await updateCard(card.id, {
        displayName: form.displayName,
        nickname: form.nickname ?? "",
        cardTitle: form.cardTitle ?? "",
        clothingSize: form.clothingSize ?? "",
        shoeSize: form.shoeSize ?? "",
        wish: form.wish ?? "",
        wishImage: form.wishImage,
        wishLink: safeLink(form.wishLink),
        priceRange: form.priceRange ?? "",
        funFact: form.funFact ?? "",
        notes: form.notes ?? "",
        wishItems: items.map((it) => ({ ...it, link: safeLink(it.link) })),
        avatar: form.avatar !== savedAvatar.current ? form.avatar : undefined,
      });
      setMsg(res.ok ? { ok: true, text: "Carta salva! ✨" } : { ok: false, text: res.error });
      if (res.ok) {
        savedAvatar.current = form.avatar;
        router.refresh();
      }
    });
  }

  const text = (k: keyof CardData, label: string, placeholder = "", max = 60) => (
    <label className="field">
      <span className="label">{label}</span>
      <input value={(form[k] as string) ?? ""} onChange={set(k)} maxLength={max} placeholder={placeholder} className="input" />
    </label>
  );

  const ideasCount = items.filter((it) => it.text.trim() || it.image || it.link?.trim()).length;
  const tabs = SECTIONS.map((s) =>
    s.key === "ideias" && ideasCount > 0 ? { ...s, label: `Ideias (${ideasCount})` } : s,
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="mx-auto w-full max-w-[280px]">
        <GameCard card={{ ...form, wishItems: items } as CardData} onAvatarClick={() => fileRef.current?.click()} />
      </div>
      <p className="text-center text-on-bg-soft">
        É assim que quem te tirar vai ver a sua carta. Toque na foto da carta para {form.avatar ? "trocá-la" : "adicionar a sua"}.
      </p>
      {form.avatar && (
        <button
          type="button"
          onClick={() => setForm((f) => ({ ...f, avatar: null }))}
          className="-mt-3 self-center text-sm font-bold text-on-bg-soft underline"
        >
          Remover foto de perfil
        </button>
      )}

      <BubbleTabs tabs={tabs} value={section} onChange={setSection} label="Partes da carta" />

      <div className="panel flex flex-col gap-4">
        <TabPanel tabKey={section} className="flex flex-col gap-4">
          {section === "perfil" && (
            <>
              {text("displayName", "Nome")}
              {text("nickname", "Apelido (aparece grande na carta)", "Ex.: Vovó", 20)}
              {text("cardTitle", "Título da carta", "Ex.: Rei do churrasco", 40)}
              {text("funFact", "Curiosidade sobre você", "Ex.: Faz o melhor pudim", 140)}
            </>
          )}

          {section === "presente" && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="label">Presente que deseja</span>
                <WishFields
                  participantId={card.id}
                  value={mainWish}
                  onChange={setMainWish}
                  onBusy={onBusy}
                  label="Presente que deseja"
                  placeholder="Ex.: Livro de receitas"
                  maxText={140}
                />
              </div>
              <label className="field">
                <span className="label">Faixa de preço</span>
                <input value={form.priceRange ?? ""} onChange={set("priceRange")} list="price-options" maxLength={40} className="input" />
                <datalist id="price-options">
                  {PRICE_OPTIONS.map((o) => (
                    <option key={o} value={o} />
                  ))}
                </datalist>
              </label>
              <div className="grid grid-cols-2 gap-3">
                {text("clothingSize", "Roupa", "Ex.: M / 42", 20)}
                {text("shoeSize", "Calçado", "Ex.: 38", 20)}
              </div>
            </>
          )}

          {section === "ideias" && (
            <fieldset className="flex flex-col gap-3">
              <legend className="label mb-1.5">Outras ideias de presente</legend>
              <p className="-mt-1 text-sm text-ink-soft">
                Em cada ideia você pode colocar uma foto (ex.: print do produto) e o link de onde comprar.
              </p>
              {items.map((it, i) => (
                <WishFields
                  key={i}
                  participantId={card.id}
                  value={it}
                  onChange={(patch) => setItem(i, patch)}
                  onBusy={onBusy}
                  label={`Ideia de presente ${i + 1}`}
                  placeholder={`Ideia ${i + 1}`}
                  onRemove={() => setItems((arr) => (arr.length > 1 ? arr.filter((_, j) => j !== i) : [EMPTY]))}
                />
              ))}
              {items.length < MAX_WISH_ITEMS && (
                <button
                  type="button"
                  onClick={() => setItems((a) => [...a, EMPTY])}
                  className="self-start font-bold text-accent-ink underline"
                >
                  ＋ Adicionar ideia
                </button>
              )}
            </fieldset>
          )}

          {section === "notas" && (
            <label className="field">
              <span className="label">Observações</span>
              <textarea
                value={form.notes ?? ""}
                onChange={set("notes")}
                maxLength={300}
                rows={4}
                className="input !py-3"
                placeholder="Ex.: não precisa ser caro, vale algo feito à mão"
              />
            </label>
          )}
        </TabPanel>

        {msg && (
          <p role="status" className={`rounded-xl px-4 py-3 font-bold ${msg.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-danger"}`}>
            {msg.text}
          </p>
        )}
        <button
          type="button"
          onClick={save}
          disabled={pending || busy > 0}
          className="btn-primary w-full !min-h-14"
        >
          {pending ? "Salvando…" : "Salvar carta"}
        </button>
      </div>

      {/* the avatar picker lives outside the tabs so it survives tab changes */}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            const avatar = await resizeImage(file);
            setForm((f) => ({ ...f, avatar }));
          } catch {
            setMsg({ ok: false, text: "Não consegui ler essa imagem." });
          }
        }}
      />
    </div>
  );
}
