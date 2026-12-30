import { readFile } from "node:fs/promises";
export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "no-cache");
  setHeader(event, "Content-Type", "application/json");
  try {
    return await readFile(".snapshots/current.json", "utf8");
  } catch (e: any) {
    if (e.code === "ENOENT") return { version: 0, categories: [] };
    throw e;
  }
});
