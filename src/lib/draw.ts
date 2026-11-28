// Pure Secret Santa draw logic (no server deps) so the organizer UI can validate live.

export type Pair = { giverId: string; receiverId: string };

export type Feasibility =
  | { ok: true }
  | { ok: false; reason: "too_few" | "no_option" | "no_giver" | "impossible"; ids: string[] };

type RandomInt = (maxExclusive: number) => number;

const defaultRandomInt: RandomInt = (max) => {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] % max;
};

function buildAllowed(ids: string[], exclusions: Pair[]): boolean[][] {
  const index = new Map(ids.map((id, i) => [id, i]));
  const allowed = ids.map((_, i) => ids.map((__, j) => i !== j));
  for (const ex of exclusions) {
    const g = index.get(ex.giverId);
    const r = index.get(ex.receiverId);
    if (g !== undefined && r !== undefined) allowed[g][r] = false;
  }
  return allowed;
}

/** Kuhn augmenting-path bipartite matching restricted to free givers/receivers. Returns matched count. */
function maxMatching(allowed: boolean[][], freeGivers: number[], freeReceivers: Set<number>): number {
  const matchOfReceiver = new Map<number, number>();
  const tryAssign = (g: number, seen: Set<number>): boolean => {
    for (const r of freeReceivers) {
      if (!allowed[g][r] || seen.has(r)) continue;
      seen.add(r);
      const current = matchOfReceiver.get(r);
      if (current === undefined || tryAssign(current, seen)) {
        matchOfReceiver.set(r, g);
        return true;
      }
    }
    return false;
  };
  let count = 0;
  for (const g of freeGivers) if (tryAssign(g, new Set())) count++;
  return count;
}

export function checkFeasibility(ids: string[], exclusions: Pair[]): Feasibility {
  if (ids.length < 3) return { ok: false, reason: "too_few", ids: [] };
  const allowed = buildAllowed(ids, exclusions);
  const noOption = ids.filter((_, i) => !allowed[i].some(Boolean));
  if (noOption.length) return { ok: false, reason: "no_option", ids: noOption };
  const noGiver = ids.filter((_, j) => !allowed.some((row) => row[j]));
  if (noGiver.length) return { ok: false, reason: "no_giver", ids: noGiver };
  const all = ids.map((_, i) => i);
  if (maxMatching(allowed, all, new Set(all)) < ids.length) {
    // Hall condition fails for some group: report the most constrained people.
    const minOptions = Math.min(...allowed.map((row) => row.filter(Boolean).length));
    return {
      ok: false,
      reason: "impossible",
      ids: ids.filter((_, i) => allowed[i].filter(Boolean).length === minOptions),
    };
  }
  return { ok: true };
}

/**
 * Random draw honoring exclusions. Assigns the most constrained giver first and, at each step,
 * only commits a choice if the remaining givers can still be perfectly matched (no dead ends).
 */
export function draw(ids: string[], exclusions: Pair[], randomInt: RandomInt = defaultRandomInt): Pair[] {
  const feasibility = checkFeasibility(ids, exclusions);
  if (!feasibility.ok) throw new DrawError(feasibility);

  const allowed = buildAllowed(ids, exclusions);
  const freeReceivers = new Set(ids.map((_, i) => i));
  let freeGivers = ids.map((_, i) => i);
  const result: Pair[] = [];

  while (freeGivers.length) {
    const options = freeGivers.map((g) => [...freeReceivers].filter((r) => allowed[g][r]).length);
    const min = Math.min(...options);
    const tied = freeGivers.filter((_, k) => options[k] === min);
    const giver = tied[randomInt(tied.length)];

    const candidates = shuffle([...freeReceivers].filter((r) => allowed[giver][r]), randomInt);
    const rest = freeGivers.filter((g) => g !== giver);
    let chosen = -1;
    for (const r of candidates) {
      freeReceivers.delete(r);
      if (maxMatching(allowed, rest, freeReceivers) === rest.length) {
        chosen = r;
        break;
      }
      freeReceivers.add(r);
    }
    if (chosen < 0) throw new Error("Unexpected dead end in draw");
    result.push({ giverId: ids[giver], receiverId: ids[chosen] });
    freeGivers = rest;
  }
  return result;
}

/**
 * Participants mode: the receivers `giverId` may still get, given the pairs already picked.
 * Only receivers that keep everyone else perfectly matchable are offered, so a pick never
 * leaves a later participant without a valid card (the event must be feasible to begin with).
 */
export function validChoices(ids: string[], exclusions: Pair[], picked: Pair[], giverId: string): string[] {
  const g = ids.indexOf(giverId);
  if (g < 0 || picked.some((p) => p.giverId === giverId)) return [];
  const allowed = buildAllowed(ids, exclusions);
  const taken = new Set(picked.map((p) => p.receiverId));
  const done = new Set(picked.map((p) => p.giverId));
  const freeReceivers = new Set(ids.map((_, i) => i).filter((i) => !taken.has(ids[i])));
  const rest = ids.map((_, i) => i).filter((i) => i !== g && !done.has(ids[i]));
  const out: string[] = [];
  // iterate over a copy: re-adding to a Set while iterating it would visit the item again
  for (const r of [...freeReceivers]) {
    if (!allowed[g][r]) continue;
    freeReceivers.delete(r);
    if (maxMatching(allowed, rest, freeReceivers) === rest.length) out.push(ids[r]);
    freeReceivers.add(r);
  }
  return out;
}

/** Random pick among the valid choices (a face-down card hides which one). */
export function pickReceiver(
  ids: string[],
  exclusions: Pair[],
  picked: Pair[],
  giverId: string,
  randomInt: RandomInt = defaultRandomInt,
): string | null {
  const choices = validChoices(ids, exclusions, picked, giverId);
  return choices.length ? choices[randomInt(choices.length)] : null;
}

function shuffle<T>(arr: T[], randomInt: RandomInt): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export class DrawError extends Error {
  constructor(public feasibility: Extract<Feasibility, { ok: false }>) {
    super(`Draw not possible: ${feasibility.reason}`);
  }
}

export function describeFeasibility(f: Feasibility, nameOf: (id: string) => string): string | null {
  if (f.ok) return null;
  const names = f.ids.map(nameOf).join(", ");
  switch (f.reason) {
    case "too_few":
      return "São necessários pelo menos 3 participantes para sortear.";
    case "no_option":
      return `${names} não tem ninguém válido para tirar. Remova alguma regra de bloqueio.`;
    case "no_giver":
      return `Ninguém pode tirar ${names}. Remova alguma regra de bloqueio.`;
    case "impossible":
      return `As regras atuais tornam o sorteio impossível (verifique os bloqueios de ${names}).`;
  }
}
