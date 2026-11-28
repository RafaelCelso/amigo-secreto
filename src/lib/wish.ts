/** A gift idea on someone's card: a short text, optionally a photo (app path in R2) and a product link. */
export type WishItem = { text: string; image: string | null; link: string | null };

/** What the wish_items column may hold: older rows store plain strings or objects without a link. */
export type StoredWish = string | { text?: unknown; image?: unknown; link?: unknown };

export const MAX_WISH_ITEMS = 8;
export const MAX_LINK_CHARS = 500;

/**
 * A product link safe to render as <a href>: http(s) only ("loja.com/x" gets https://), else null.
 */
export function safeLink(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || s.length > MAX_LINK_CHARS || /\s/.test(s)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Short label for a link: the shop's domain ("www." dropped). */
export const linkLabel = (href: string) => {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return href;
  }
};

/** Normalizes stored wish items (legacy strings or objects) into WishItem[]. */
export function toWishItems(raw: readonly StoredWish[] | null | undefined): WishItem[] {
  return (raw ?? []).flatMap((w): WishItem[] => {
    if (typeof w === "string") return w ? [{ text: w, image: null, link: null }] : [];
    if (!w || typeof w !== "object") return [];
    const text = typeof w.text === "string" ? w.text : "";
    const image = typeof w.image === "string" ? w.image : null;
    const link = safeLink(w.link);
    return text || image || link ? [{ text, image, link }] : [];
  });
}
