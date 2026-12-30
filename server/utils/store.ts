import { PrismaClient, Prisma } from "@prisma/client";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { calculate } from "../../lib/engine";

export const db = new PrismaClient();
export const include = {
  players: { orderBy: { seed: "asc" } },
  games: true,
} as const;
export async function view(tx: Prisma.TransactionClient, publicOnly = false) {
  const { version, published } = await tx.control.findUniqueOrThrow({
    where: { id: 1 },
  });
  const events = await tx.event.findMany({
    orderBy: { id: "desc" },
    include: { categories: { orderBy: { id: "asc" }, include } },
  });
  const categories = events.flatMap((e) =>
    e.categories
      .filter((c) => !publicOnly || c.started)
      .map((c) => ({
        id: c.id,
        eventId: e.id,
        event: e.name,
        active: e.active,
        arenas: e.arenas,
        name: c.name,
        started: c.started,
        advanced: c.advanced,
        ...calculate(c),
      })),
  );
  if (publicOnly) return { version, categories };
  return {
    version,
    published,
    categories,
    events: events.map(({ categories, ...e }) => e),
    audit: await tx.audit.findMany({ take: 40, orderBy: { version: "desc" } }),
  };
}
export async function publish() {
  await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM Control WHERE id=1 FOR UPDATE`;
      const result = await view(tx, true);
      await mkdir(".snapshots", { recursive: true });
      const tmp = ".snapshots/" + randomUUID();
      await writeFile(tmp, JSON.stringify(result));
      await rename(tmp, ".snapshots/current.json");
      await tx.control.update({
        where: { id: 1 },
        data: { published: result.version },
      });
    },
    { timeout: 20000 },
  );
}
