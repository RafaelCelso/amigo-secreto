import { describe, expect, it } from "vitest";
import { linkLabel, safeLink, toWishItems } from "./wish";

describe("safeLink", () => {
  it("accepts http(s) links and adds https:// when missing", () => {
    expect(safeLink("https://loja.com/p?id=1")).toBe("https://loja.com/p?id=1");
    expect(safeLink("  www.loja.com.br/produto ")).toBe("https://www.loja.com.br/produto");
  });
  it("rejects other schemes, spaces and junk", () => {
    expect(safeLink("javascript:alert(1)")).toBeNull();
    expect(safeLink("data:text/html,hi")).toBeNull();
    expect(safeLink("um texto qualquer")).toBeNull();
    expect(safeLink("localhost")).toBeNull();
    expect(safeLink(42)).toBeNull();
  });
  it("labels a link by its domain", () => {
    expect(linkLabel("https://www.amazon.com.br/x")).toBe("amazon.com.br");
  });
});

describe("toWishItems", () => {
  it("normalizes legacy strings and objects without link", () => {
    expect(toWishItems(["Caneca", "", { text: "Fone", image: "/api/imagens/wishes/a.webp" }])).toEqual([
      { text: "Caneca", image: null, link: null },
      { text: "Fone", image: "/api/imagens/wishes/a.webp", link: null },
    ]);
  });
  it("drops unsafe stored links", () => {
    expect(toWishItems([{ text: "X", link: "javascript:alert(1)" }])[0].link).toBeNull();
  });
});
