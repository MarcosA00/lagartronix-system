import test from "node:test";
import assert from "node:assert/strict";
import { calculate } from "../lib/engine.ts";
function setup(format, n, options = {}) {
  return {
    rules: {
      format,
      target: 2,
      win: 3,
      loss: 0,
      draw: 1,
      allowDraw: false,
      tie: "Diferencia",
      groups: 2,
      qualify: 2,
      legs: 1,
      third: false,
      reset: true,
      ...options,
    },
    players: Array.from({ length: n }, (_, i) => ({
      name: "Bot" + i,
      school: "ITT",
    })),
    games: [],
    started: true,
    advanced: false,
  };
}
function finish(c, reverse = false) {
  for (let i = 0; i < 1000; i++) {
    const s = calculate(c);
    const m = s.matches.find((m) => m.state === "Listo");
    if (!m) return s;
    const flip = m.round.startsWith("Grupo")
      ? m.a > m.b
      : reverse && m.round === "Gran final";
    c.games.push({ ...m, x: flip ? 0 : 2, y: flip ? 2 : 0, arena: 1 });
  }
  throw Error("Ciclo");
}
for (let n = 2; n <= 24; n++) {
  test("Eliminación y pases libres · " + n, () => {
    const direct = finish(setup("Directa", n));
    assert.equal(direct.matches.length, n - 1);
    assert.equal(direct.champion, 0);
    for (const reset of [true, false]) {
      const s = finish(setup("Doble", n, { reset }), true);
      assert.equal(s.matches.length, 2 * n - 2 + Number(reset));
      assert.ok(s.complete);
      if (reset) assert.ok(s.rows.slice(1).every((r) => r.lost === 2));
    }
  });
}
test("Liga impar a dos vueltas", () => {
  const s = finish(setup("Liga", 7, { legs: 2 }));
  assert.equal(s.matches.length, 42);
  assert.equal(new Set(s.matches.map((m) => m.a + "-" + m.b)).size, 42);
  assert.ok(s.rows.every((r) => r.played === 12));
});
test("Clasificación, transición explícita y final", () => {
  const c = setup("Grupos + directa", 8);
  let s = finish(c);
  assert.equal(s.canAdvance, true);
  c.advanced = true;
  s = finish(c);
  assert.equal(s.matches.length, 15);
  assert.equal(s.champion, 0);
});
test("Empate bloquea el avance", () => {
  const c = setup("Grupos + doble", 4, { target: 0, allowDraw: true });
  c.games = calculate(c).matches.map((m) => ({ ...m, x: 1, y: 1 }));
  assert.equal(calculate(c).canAdvance, false);
  c.rules.priority = [0, 0, 2, 3];
  assert.throws(() => calculate(c), /siembra/);
  c.rules.priority = [0, 1, 2, 3];
  assert.equal(calculate(c).canAdvance, true);
});
test("Corrección incompatible, meta y empate", () => {
  const c = setup("Directa", 4, { third: true });
  finish(c);
  assert.equal(c.games.length, 4);
  c.games[0].x = 3;
  assert.throws(() => calculate(c), /exactamente/);
  c.games[0].x = 0;
  assert.throws(() => calculate(c), /ganador/);
  c.games[0].y = 2;
  assert.throws(() => calculate(c), /afectaría/);
});
