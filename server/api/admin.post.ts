import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { calculate, check, Invalid, ruleSchema } from "../../lib/engine";
import { db, include, publish, view } from "../utils/store";
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const name = z.string().trim().min(1).max(120);
const id = z.number().int().positive();
const player = z.object({ name, school: name });
const score = z.number().int().min(0).max(9999);
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("event"), name, arenas: id.max(100) }),
  z.object({ action: z.literal("close"), id }),
  z.object({
    action: z.literal("category"),
    eventId: id,
    name,
    rules: ruleSchema.omit({ priority: true }),
  }),
  z.object({
    action: z.literal("players"),
    id,
    players: z.array(player).min(2),
  }),
  z.object({ action: z.literal("start"), id }),
  z.object({
    action: z.literal("resolve"),
    id,
    priority: z.array(z.number().int().nonnegative()),
    reason: name,
  }),
  z.object({ action: z.literal("advance"), id }),
  z.object({ action: z.literal("fight"), id, number: id, arena: id }),
  z.object({
    action: z.literal("score"),
    id,
    number: id,
    x: score,
    y: score,
    reason: z.string().trim().max(300).optional(),
  }),
]);
let attempts = 0,
  until = 0;
export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "no-store");
  const origin = getHeader(event, "origin");
  const expected =
    process.env.ADMIN_ORIGIN || "http://" + getHeader(event, "host");
  if (
    !origin ||
    origin !== expected ||
    getHeader(event, "x-critla") !== "1" ||
    !getHeader(event, "content-type")?.startsWith("application/json")
  )
    throw createError({ statusCode: 403 });
  if (Number(getHeader(event, "content-length") ?? Infinity) > 1024 * 1024)
    throw createError({ statusCode: 413 });
  const body = await readBody(event);
  const fail = (message: string, statusCode = 400) =>
    createError({ statusCode, message });
  const key = digest(getCookie(event, "judge") || "");
  try {
    if (body.action === "login") {
      if (Date.now() > until) {
        until = Date.now() + 60000;
        attempts = 0;
      }
      if (++attempts > 8)
        throw fail("Demasiados intentos. Espera un minuto.", 429);
      const [salt, hash] = (process.env.ADMIN_HASH || "").split(":");
      if (!salt || !hash) throw fail("Falta configurar ADMIN_HASH", 503);
      const actual = (await promisify(scrypt)(
        z.string().max(256).parse(body.password),
        salt,
        64,
      )) as Buffer;
      if (!timingSafeEqual(actual, Buffer.from(hash, "hex")))
        throw fail("Clave incorrecta", 401);
      attempts = 0;
      const token = randomBytes(32).toString("hex");
      await db.session.deleteMany({ where: { expires: { lt: new Date() } } });
      await db.session.create({
        data: {
          digest: digest(token),
          expires: new Date(Date.now() + 28800000),
        },
      });
      setCookie(event, "judge", token, {
        httpOnly: true,
        sameSite: "strict",
        secure: expected.startsWith("https:"),
        path: "/api",
        maxAge: 28800,
      });
    } else {
      const session = await db.session.findUnique({ where: { digest: key } });
      if (!session || session.expires <= new Date())
        throw fail("Inicia sesión", 401);
      if (body.action === "logout") {
        await db.session.deleteMany({ where: { digest: key } });
        deleteCookie(event, "judge", { path: "/api" });
        return { ok: true };
      }
      if (!["read", "publish"].includes(body.action)) {
        const cmd = command.parse(body);
        const requestId = z.string().uuid().parse(body.requestId);
        const version = z.number().int().nonnegative().parse(body.version);
        await db.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM Control WHERE id=1 FOR UPDATE`;
            const prior = await tx.audit.findUnique({ where: { requestId } });
            if (prior) {
              check(
                prior.action === cmd.action && prior.version === version + 1,
                "Solicitud duplicada",
              );
              return;
            }
            const locked = await tx.control.updateMany({
              where: { id: 1, version },
              data: { version: { increment: 1 } },
            });
            if (!locked.count)
              throw fail(
                "Hay una revisión más reciente. Actualiza el panel.",
                409,
              );
            let before: unknown = null;
            if (cmd.action === "event") {
              await tx.event.create({
                data: { name: cmd.name, arenas: cmd.arenas },
              });
            } else if (cmd.action === "close") {
              const e = await tx.event.findUniqueOrThrow({
                where: { id: cmd.id },
                include: { categories: { include } },
              });
              check(
                e.active &&
                  e.categories.length &&
                  e.categories.every((c) => calculate(c).complete),
                "Quedan categorías pendientes",
              );
              await tx.event.update({
                where: { id: e.id },
                data: { active: false },
              });
            } else if (cmd.action === "category") {
              const e = await tx.event.findUniqueOrThrow({
                where: { id: cmd.eventId },
              });
              check(e.active, "Evento cerrado");
              check(
                !cmd.rules.target || !cmd.rules.allowDraw,
                "No se permiten empates con meta de victorias",
              );
              await tx.category.create({
                data: { name: cmd.name, rules: cmd.rules, eventId: e.id },
              });
            } else {
              const where = { id: cmd.id };
              const c = await tx.category.findUniqueOrThrow({
                where,
                include: { ...include, event: true },
              });
              check(c.event.active, "Evento cerrado");
              const state = calculate(c);
              if (cmd.action === "resolve") {
                check(state.tied, "No hay empates pendientes");
                const rules = { ...state.rules, priority: cmd.priority };
                calculate({ ...c, rules });
                await tx.category.update({ where, data: { rules } });
              } else if (cmd.action === "players") {
                check(!c.started, "Inscripciones cerradas");
                before = c.players;
                check(
                  new Set(cmd.players.map((p) => p.name.toLowerCase())).size ===
                    cmd.players.length,
                  "Robots duplicados",
                );
                await tx.player.deleteMany({ where: { categoryId: c.id } });
                await tx.player.createMany({
                  data: cmd.players.map((p, seed) => ({
                    ...p,
                    seed,
                    categoryId: c.id,
                  })),
                });
              } else if (cmd.action === "start" || cmd.action === "advance") {
                const advance = cmd.action === "advance";
                check(
                  advance ? state.canAdvance : !c.started,
                  "Transición inválida",
                );
                const rules = state.rules;
                const n = c.players.length;
                const size = Math.ceil(
                  n / (rules.format.startsWith("Grupos") ? rules.groups : 1),
                );
                check(
                  !rules.format.startsWith("Grupos") || rules.groups <= n / 2,
                  "Grupos insuficientes",
                );
                check(
                  ![
                    "Liga",
                    "Grupos",
                    "Grupos + directa",
                    "Grupos + doble",
                  ].includes(rules.format) || size * n * rules.legs <= 100000,
                  "Calendario demasiado grande. Reduce vueltas o aumenta grupos.",
                );
                const next = await tx.category.update({
                  where,
                  data: { started: true, advanced: advance },
                  include,
                });
                calculate(next);
              } else {
                const m = state.matches.find((m) => m.number === cmd.number);
                check(m, "Combate inexistente");
                const ref = { categoryId: c.id, number: m.number };
                if (cmd.action === "fight") {
                  check(
                    m.state === "Listo" && cmd.arena <= c.event.arenas,
                    "Combate o dohyo no disponible",
                  );
                  const busy = await tx.game.findMany({
                    where: { category: { eventId: c.eventId }, x: null },
                    include: {
                      category: { include: { players: include.players } },
                    },
                  });
                  const names = [c.players[m.a].name, c.players[m.b].name].map(
                    (s) => s.toLowerCase(),
                  );
                  for (const g of busy) {
                    check(g.arena !== cmd.arena, "Dohyo ocupado");
                    check(
                      ![g.a, g.b].some((i) =>
                        names.includes(
                          g.category.players[i].name.toLowerCase(),
                        ),
                      ),
                      "Robot ocupado",
                    );
                  }
                  await tx.game.create({
                    data: { ...ref, a: m.a, b: m.b, arena: cmd.arena },
                  });
                } else {
                  check(
                    m.state === "En vivo" || m.state === "Finalizado",
                    "Primero inicia el combate",
                  );
                  if (m.state === "Finalizado") {
                    check(cmd.reason, "Indica el motivo de corrección");
                    check(
                      !c.advanced || !m.round.startsWith("Grupo"),
                      "Clasificación cerrada tras el avance",
                    );
                  }
                  before = m;
                  if (state.rules.priority && !c.advanced) {
                    const { priority, ...rules } = state.rules;
                    await tx.category.update({ where, data: { rules } });
                  }
                  await tx.game.update({
                    where: { categoryId_number: ref },
                    data: { x: cmd.x, y: cmd.y },
                  });
                  calculate(
                    await tx.category.findUniqueOrThrow({ where, include }),
                  );
                }
              }
            }
            await tx.audit.create({
              data: {
                version: version + 1,
                requestId,
                action: cmd.action,
                payload: JSON.parse(JSON.stringify({ cmd, before })),
              },
            });
          },
          { timeout: 20000 },
        );
      }
    }
    if (!["read", "login"].includes(body.action)) {
      try {
        await publish();
      } catch {
        console.error("Publicación pendiente");
      }
    }
    return await db.$transaction((tx) => view(tx));
  } catch (e: any) {
    if (e instanceof Invalid) throw fail(e.message);
    if (e instanceof z.ZodError)
      throw fail("Valor inválido en " + e.issues[0].path.join("."));
    if (e.code === "P2002") throw fail("Nombre duplicado");
    if (e.code === "P2025") throw fail("Registro inexistente");
    throw e;
  }
});
