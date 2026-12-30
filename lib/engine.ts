import { z } from "zod";
const points = z.number().int().min(-1000).max(1000);
export const ruleSchema = z.object({
  priority: z.array(z.number().int().nonnegative()).optional(),
  format: z.enum([
    "Liga",
    "Directa",
    "Doble",
    "Grupos",
    "Grupos + directa",
    "Grupos + doble",
  ]),
  target: z.number().int().min(0).max(9999),
  win: points,
  loss: points,
  draw: points,
  allowDraw: z.boolean(),
  tie: z.enum(["Diferencia", "Victorias", "A favor"]),
  groups: z.number().int().positive(),
  qualify: z.number().int().positive(),
  legs: z.number().int().min(1).max(10),
  third: z.boolean(),
  reset: z.boolean(),
});
export type Rules = z.infer<typeof ruleSchema>;
type RecordGame = {
  number: number;
  a: number;
  b: number;
  arena: number;
  x: number | null;
  y: number | null;
};
type Input = {
  players: { name: string; school: string }[];
  rules: unknown;
  games: RecordGame[];
  started: boolean;
  advanced: boolean;
};
export class Invalid extends Error {}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Invalid(message);
}
export function calculate(c: Input) {
  const rules = ruleSchema.parse(c.rules);
  const { format, groups, qualify, target } = rules;
  const grouped = format.startsWith("Grupos");
  const playoffs = format.includes("+");
  const double = format.toLowerCase().endsWith("doble");
  const ids = c.players.map((_, i) => i);
  const stats = c.players.map(({ name, school }, id) => ({
    id,
    name,
    school,
    group: 0,
    wins: 0,
    lost: 0,
    played: 0,
    delta: 0,
    points: 0,
    scored: 0,
    rank: 0,
    place: 0,
  }));
  const saved = new Map(c.games.map((g) => [g.number, g]));
  type Slot = number | null; // null es pase libre, -1 es una dependencia pendiente
  const matches: {
    a: number;
    b: number;
    number: number;
    arena: number;
    x: number | null;
    y: number | null;
    state: string;
    round: string;
  }[] = [];
  const qualified = new Set<number>();
  let champion: Slot = -1,
    canAdvance = false,
    complete = false;
  const absent = { winner: null, loser: null };
  function play(
    a: Slot,
    b: Slot,
    round: string,
    knockout = true,
  ): { winner: Slot; loser: Slot } {
    if (a === null || b === null) return { ...absent, winner: a ?? b };
    const number = matches.length + 1;
    const g = saved.get(number);
    const ready = a >= 0 && b >= 0;
    const x = g?.x ?? null,
      y = g?.y ?? null;
    const done = x !== null && y !== null;
    matches.push({
      number,
      a,
      b,
      round,
      x,
      y,
      arena: g?.arena ?? 0,
      state: done
        ? "Finalizado"
        : g
          ? "En vivo"
          : ready
            ? "Listo"
            : "Pendiente",
    });
    if (g) {
      check(
        ready && g.a === a && g.b === b,
        "La corrección afectaría al combate iniciado #" + number,
      );
      saved.delete(number);
    }
    if (!done) return { winner: -1, loser: -1 };
    check(
      x !== y || (!knockout && rules.allowDraw && !target),
      "Se requiere un ganador",
    );
    check(
      !target || Math.max(x, y) === target,
      "El ganador debe llegar exactamente a " + target,
    );
    for (const [id, p, q] of [
      [a, x, y],
      [b, y, x],
    ]) {
      const r = stats[id];
      r.played++;
      r.scored += p;
      r.delta += p - q;
      if (p > q) {
        r.wins++;
        r.points += rules.win;
      } else if (p < q) {
        r.lost++;
        r.points += rules.loss;
      } else r.points += rules.draw;
    }
    return x > y ? { winner: a, loser: b } : { winner: b, loser: a };
  }
  function league(players: number[], group: number) {
    const ring = [...players];
    players.forEach((id) => (stats[id].group = group));
    if (ring.length % 2) ring.push(-1);
    for (let v = 0; v < rules.legs; v++) {
      for (let i = 1; i < ring.length; i++) {
        for (let j = 0; j < ring.length / 2; j++) {
          const a = ring[j],
            b = ring[ring.length - 1 - j];
          if (a >= 0 && b >= 0)
            play(
              v % 2 ? b : a,
              v % 2 ? a : b,
              (group ? "Grupo " + group + " · " : "") +
                "V" +
                (v + 1) +
                " R" +
                i,
              false,
            );
        }
        ring.splice(1, 0, ring.pop()!);
      }
    }
  }
  function bracket(players: number[]) {
    players.forEach((id) => qualified.add(id));
    let order = [0, 1];
    while (order.length < players.length) {
      const n = order.length * 2;
      order = order.flatMap((i) => [i, n - 1 - i]);
    }
    let upper: Slot[] = order.map((i) => players[i] ?? null),
      lower: Slot[] = [];
    let round = 0,
      lr = 0;
    function pairs(list: Slot[], label: string) {
      return Array.from({ length: list.length / 2 }, (_, i) =>
        play(list[i * 2], list[i * 2 + 1], label),
      );
    }
    while (upper.length > 1) {
      round++;
      const games = pairs(
        upper,
        upper.length === 2
          ? double
            ? "Final superior"
            : "Final"
          : "Superior R" + round,
      );
      upper = games.map((g) => g.winner);
      const drop = games.map((g) => g.loser);
      if (double) {
        if (round === 1) lower = drop;
        else {
          const survivors = pairs(lower, "Inferior R" + ++lr).map(
            (g) => g.winner,
          );
          drop.reverse();
          const label = "Inferior R" + ++lr;
          lower = survivors.map((s, i) => play(s, drop[i], label).winner);
        }
      } else if (drop.length === 2 && rules.third) {
        const bronze = play(drop[0], drop[1], "Tercer puesto");
        if (bronze.winner != null && bronze.winner >= 0)
          stats[bronze.winner].place = 3;
      }
    }
    let first = upper[0];
    if (double) {
      first = play(upper[0], lower[0], "Gran final").winner;
      if (rules.reset && first !== -1 && first === lower[0])
        first = play(upper[0], lower[0], "Reinicio").winner;
    }
    if (first != null && first >= 0) {
      champion = first;
      stats[first].place = 1;
      const last = matches.at(-1)!;
      stats[last.a === first ? last.b : last.a].place = 2;
    }
  }
  const metric =
    rules.tie === "Diferencia"
      ? "delta"
      : rules.tie === "Victorias"
        ? "wins"
        : "scored";
  const priority = new Map(rules.priority?.map((id, i) => [id, i]));
  if (rules.priority)
    check(
      priority.size === ids.length &&
        rules.priority.length === ids.length &&
        ids.every((id) => priority.has(id)),
      "Incluye cada número de siembra una sola vez",
    );
  function compare(a: number, b: number) {
    return (
      stats[b].points - stats[a].points ||
      stats[b][metric] - stats[a][metric] ||
      (priority.get(a) ?? 0) - (priority.get(b) ?? 0)
    );
  }
  if (c.started) {
    check(ids.length >= 2, "Inscribe al menos dos robots");
    if (grouped) {
      check(
        ids.length >= 2 * groups &&
          (!playoffs ||
            (groups * qualify >= 2 && groups * qualify <= ids.length)),
        "Grupos o cupos incompatibles",
      );
      const pools = Array.from({ length: groups }, (_, i) =>
        ids.filter((id) => id % groups === i),
      );
      pools.forEach((p, i) => league(p, i + 1));
      const ranked = pools.map((p) => p.sort(compare));
      canAdvance =
        playoffs &&
        !c.advanced &&
        matches.every((m) => m.state === "Finalizado") &&
        ranked.every((p) =>
          p
            .slice(0, qualify)
            .every(
              (id, i) => i + 1 === p.length || compare(id, p[i + 1]) !== 0,
            ),
        );
      if (c.advanced) {
        const seeds = Array.from({ length: qualify }, (_, i) =>
          ranked.map((p) => p[i]),
        ).flat();
        bracket(seeds);
      }
    } else if (format === "Liga") league(ids, 0);
    else bracket(ids);
    complete =
      (!playoffs || c.advanced) &&
      matches.every((m) => m.state === "Finalizado");
  }
  check(!saved.size, "Hay combates dependientes registrados");
  const knockout = c.advanced || format === "Directa" || (double && !grouped);
  // En eliminación, ordenar por última ronda alcanzada y compartir puesto en la misma ronda.
  const exit = new Map<number, number>();
  const losses = new Map<number, number>();
  const rounds = [...new Set(matches.map((m) => m.round))];
  if (knockout)
    for (const m of matches) {
      if (m.state === "Finalizado" && !m.round.startsWith("Grupo")) {
        const loser = m.x! > m.y! ? m.b : m.a;
        losses.set(loser, (losses.get(loser) ?? 0) + 1);
        if (
          !double ||
          losses.get(loser) === 2 ||
          (m.round === "Gran final" && !rules.reset)
        )
          exit.set(loser, rounds.indexOf(m.round));
      }
    }
  function order(a: number, b: number) {
    if (knockout) {
      if (qualified.has(a) !== qualified.has(b))
        return qualified.has(a) ? -1 : 1;
      if (!qualified.has(a)) return compare(a, b);
      const place = (id: number) =>
        stats[id].place || (exit.has(id) ? 999 : 2.5);
      return (
        place(a) - place(b) ||
        (exit.get(b) ?? Infinity) - (exit.get(a) ?? Infinity) ||
        0
      );
    }
    return stats[a].group - stats[b].group || compare(a, b);
  }
  const rows = ids.sort(order).map((i) => stats[i]);
  let start = 0;
  rows.forEach((r, i) => {
    if (i && !knockout && r.group !== rows[i - 1].group) start = i;
    r.rank =
      i && order(rows[i - 1].id, r.id) === 0 ? rows[i - 1].rank : i - start + 1;
  });
  if (format === "Liga" && complete && rows[1].rank !== 1)
    champion = rows[0].id;
  const tied =
    !knockout &&
    matches.length > 0 &&
    matches.every((m) => m.state === "Finalizado") &&
    rows.some(
      (r, i) =>
        i > 0 && r.rank === rows[i - 1].rank && r.group === rows[i - 1].group,
    );
  return {
    tied,
    rules,
    rows,
    matches,
    canAdvance,
    complete,
    champion,
    teams: c.players.map((p) => [p.name, p.school]),
  };
}
