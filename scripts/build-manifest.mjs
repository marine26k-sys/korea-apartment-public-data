#!/usr/bin/env node
// 데이터 파일 수와 갱신 시각을 manifest로 남긴다.
import { readdir, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

async function countJson(dir) {
  let count = 0;
  let bytes = 0;
  try {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const child = await countJson(full);
        count += child.count;
        bytes += child.bytes;
      } else if (entry.name.endsWith(".json")) {
        count += 1;
        bytes += (await stat(full)).size;
      }
    }
  } catch {}
  return { count, bytes };
}

const kinds = {};
for (const kind of ["analyze", "presale", "rent"]) kinds[kind] = await countJson(path.join("data", kind));
let cheongyakCount = 0;
try {
  const parsed = JSON.parse(await readFile("data/cheongyak.json", "utf8"));
  cheongyakCount = Array.isArray(parsed.items) ? parsed.items.length : 0;
} catch {}

const reb = {};
for (const [key, file] of [["prices", "data/reb-apartment-prices.json"], ["index", "data/reb-weekly-index.json"]]) {
  try {
    const parsed = JSON.parse(await readFile(file, "utf8"));
    reb[key] = {
      asOf: parsed.asOf || parsed.meta?.monthly?.asOf || null,
      weeklyAsOf: parsed.meta?.weekly?.asOf || null,
      updatedAt: parsed.updatedAt || null,
      bytes: (await stat(file)).size,
    };
  } catch { reb[key] = null; }
}

let lh = null;
try {
  const parsed = JSON.parse(await readFile("data/lh-sale.json", "utf8"));
  lh = {
    count: Array.isArray(parsed.items) ? parsed.items.length : 0,
    updatedAt: parsed.updated_at || null,
    bytes: (await stat("data/lh-sale.json")).size,
  };
} catch {}

let moveIn = null;
try {
  const parsed = JSON.parse(await readFile("data/move-in.json", "utf8"));
  moveIn = {
    count: Array.isArray(parsed.items) ? parsed.items.length : 0,
    historyCount: Array.isArray(parsed.history) ? parsed.history.length : 0,
    sourceAsOf: parsed.sourceAsOf || null,
    historicalAsOf: parsed.historicalAsOf || null,
    updatedAt: parsed.updatedAt || null,
    bytes: (await stat("data/move-in.json")).size,
  };
} catch {}

await mkdir("data", { recursive: true });
await writeFile("data/manifest.json", JSON.stringify({
  generatedAt: new Date().toISOString(),
  regions: 98,
  tradeHistoryMonths: 73,
  kinds,
  cheongyakCount,
  reb,
  lh,
  moveIn,
}, null, 2) + "\n");
console.log("manifest 생성 완료");
