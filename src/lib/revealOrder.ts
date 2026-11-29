/**
 * Order for the live reveal, like a family circle: whoever was just revealed is the next to reveal.
 * When a chain closes (back to someone already revealed), the next chain starts with the earliest
 * participant not revealed yet. `order` is the participants' display order.
 */
export function revealOrder(order: string[], pairs: { giverId: string; receiverId: string }[]) {
  const to = new Map(pairs.map((p) => [p.giverId, p.receiverId]));
  const done = new Set<string>();
  const out: { giverId: string; receiverId: string; newRound: boolean }[] = [];
  for (const start of order) {
    let g: string | undefined = start;
    let first = true;
    while (g && to.has(g) && !done.has(g)) {
      done.add(g);
      const r: string = to.get(g)!;
      out.push({ giverId: g, receiverId: r, newRound: first && out.length > 0 });
      first = false;
      g = r;
    }
  }
  return out;
}
