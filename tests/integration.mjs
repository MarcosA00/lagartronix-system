import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
const dir = resolve(".local/test");
await mkdir(dir, { recursive: true });
const url = process.env.TEST_DATABASE_URL;
if (!url || !url.endsWith("/critla_test"))
  throw Error("Se requiere una base de pruebas");
const db = new PrismaClient({ datasourceUrl: url });
const port = 34192;
const origin = "http://127.0.0.1:" + port;
const app = spawn(process.execPath, [resolve(".output/server/index.mjs")], {
  cwd: dir,
  env: {
    ...process.env,
    ADMIN_ORIGIN: origin,
    DATABASE_URL: url,
    HOST: "127.0.0.1",
    PORT: String(port),
  },
  stdio: "inherit",
});
let cookie = "",
  state;
const send = async (action, args = {}, status = 200) => {
  const res = await fetch(origin + "/api/admin", {
    method: "POST",
    headers: {
      cookie,
      origin,
      "x-critla": "1",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      action,
      version: state?.version,
      requestId: randomUUID(),
      ...args,
    }),
  });
  const payload = await res.json();
  assert.equal(res.status, status, JSON.stringify(payload).slice(0, 240));
  if (res.headers.has("set-cookie"))
    cookie = res.headers.get("set-cookie").split(";")[0];
  if (res.ok) state = payload;
};
try {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(origin + "/admin")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  await send("read", {}, 401);
  await send("login", {
    password: (await readFile(".local/clave-juez.txt", "utf8")).trim(),
  });
  const name = "Test " + randomUUID();
  const requestId = randomUUID(),
    version = state.version;
  await send("event", { name, arenas: 2, requestId, version });
  await send("event", { name, arenas: 2, requestId, version });
  await send("event", { name: "old", arenas: 2, version }, 409);
  const eventId = state.events[0].id;
  const rules = {
    format: "Directa",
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
  };
  await send("category", { name: "Test", eventId, rules });
  const id = state.categories[0].id;
  await send("players", {
    id,
    players: ["A", "B", "C", "D"].map((name) => ({ name, school: "ITT" })),
  });
  await send("start", { id });
  await send("fight", { id, number: 1, arena: 1 });
  await send("fight", { id, number: 2, arena: 1 }, 400);
  await send("fight", { id, number: 2, arena: 2 });
  await send("score", { id, number: 1, x: 3, y: 0 }, 400);
  for (const number of [1, 2]) await send("score", { id, number, x: 2, y: 0 });
  await send("score", { id, number: 1, x: 1, y: 2, reason: "corrección" });
  await send("fight", { id, number: 3, arena: 1 });
  await send("score", { id, number: 1, x: 2, y: 1, reason: "conflicto" }, 400);
  await send("score", { id, number: 3, x: 2, y: 1 });
  await send("close", { id: eventId });
  const snapshot = await (await fetch(origin + "/api/snapshot")).json();
  assert.equal(snapshot.version, state.version);
  assert.equal(snapshot.categories[0].champion, 3);
  assert.equal(snapshot.audit, undefined);
  assert.equal(
    (await db.event.findUnique({ where: { id: eventId } })).active,
    false,
  );
  await send("logout");
  await send("read", {}, 401);
  console.log(
    "OK · autenticación, revisión, publicación, dohyos, corrección y cierre",
  );
  if (process.env.BROWSER_TEST) {
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch({
      channel: "msedge",
      headless: true,
    });
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(7000);
      page.on("pageerror", (e) => console.log(e.message));
      await page.goto(origin + "/admin");
      await page
        .locator("input[type=password]")
        .fill((await readFile(".local/clave-juez.txt", "utf8")).trim());
      await page.getByRole("button", { name: "Entrar" }).click();
      await page.getByText("Mesa de control").waitFor();
      await page.getByText("Crear evento", { exact: true }).first().click();
      await page
        .getByPlaceholder("Lagartronix 2027")
        .fill("Edge " + randomUUID());
      await page
        .getByRole("button", { name: "Crear evento", exact: true })
        .click();
      await page.getByPlaceholder("Minisumo autónomo").fill("Prueba Edge");
      await page.getByRole("button", { name: "Crear categoría" }).click();
      await page.locator("textarea").fill("Alpha,IPN\nBeta,ITT");
      page.on("dialog", (d) => d.accept());
      await page.getByText("Validar y guardar lista").click();
      await page.getByText("Iniciar y publicar lista guardada").click();
      await page.getByText("Alpha vs Beta", { exact: false }).first().click();
      await page.getByText("Iniciar combate").click();
      await page.locator(".line").filter({hasText:"En vivo"}).click();
      await page.locator(".editor input").first().fill("2");
      await page.getByText("Confirmar marcador").click();
      await page.getByText("Campeón · Alpha").waitFor();
      await page.goto(origin);
      await page.locator("tbody").getByText("Alpha").waitFor();
      console.log(
        "OK · Edge, acceso, creación, inscripción, final y clasificación pública",
      );
    } finally {
      await browser.close();
    }
  }
} finally {
  app.kill();
  await db.$disconnect();
}
