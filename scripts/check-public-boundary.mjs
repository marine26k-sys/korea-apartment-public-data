#!/usr/bin/env node
// 공개 저장소 경계 검사: 허용된 경로와 필드만 들어왔는지 확인한다.
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const allowedFiles = new Set([
  "README.md",
  ".gitignore",
  ".github/workflows/collect-trades.yml",
  ".github/workflows/collect-cheongyak.yml",
  ".github/workflows/validate.yml",
  "scripts/collect-trades.mjs",
  "scripts/collect-cheongyak.py",
  "scripts/build-manifest.mjs",
  "scripts/check-public-boundary.mjs",
  "shared/regions.mjs",
  "shared/rtms-parse.mjs",
  "shared/rtms-pages.mjs",
  "shared/trade-integrity.mjs",
  "shared/trade-batch-policy.mjs",
  "shared/trade-first-seen.mjs",
  "tests/boundary.test.mjs",
  "data/cheongyak.json",
  "data/trade-batch-status.json",
  "data/manifest.json",
]);
const allowedData = /^data\/(analyze|presale|rent)\/[^/]+\/\d{6}\.json$/;
// 금지어는 이 파일 자체에 리터럴로 남지 않도록 조각으로 조립한다.
const rx = (...parts) => new RegExp(parts.join(""), "i");
const forbidden = [
  rx("apt", "sum"),
  rx("na", "ver"),
  rx("네", "이버"),
  rx("kb", "-sale"),
  rx("master", "Id"),
  rx("na", "verId"),
  rx("전체_통합_", "매핑", "표"),
  rx("fin", "\\.land"),
  rx("크", "롤링"),
  rx("hh", "cnt"),
  rx("supply", "-area"),
  rx("tier", "-map"),
  rx("complex", "-index"),
  rx("regional", "-change"),
  rx("trade", "-feed"),
];
const tradeKeys = new Set(["apt", "umd", "area", "py", "amt", "ym", "d", "floor", "build", "direct", "ownership", "firstSeenAt"]);

async function walk(dir, prefix = "") {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(full, rel));
    else out.push(rel);
  }
  return out;
}

const files = await walk(root);
const errors = [];
for (const file of files) {
  if (!allowedFiles.has(file) && !allowedData.test(file)) errors.push(`허용되지 않은 경로: ${file}`);
  const text = await readFile(path.join(root, file), "utf8").catch(() => "");
  // 검사 스크립트 자체의 금지어 목록은 검사 대상에서 제외한다.
  if (file !== "scripts/check-public-boundary.mjs" && file !== "tests/boundary.test.mjs") {
    for (const pattern of forbidden) {
      if (pattern.test(file) || pattern.test(text)) errors.push(`금지 항목 ${pattern}: ${file}`);
    }
  }
  if (allowedData.test(file)) {
    try {
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed.items)) errors.push(`items 배열 없음: ${file}`);
      for (const item of parsed.items || []) {
        for (const key of Object.keys(item)) {
          if (!tradeKeys.has(key)) errors.push(`허용되지 않은 실거래 필드 ${key}: ${file}`);
        }
      }
    } catch {
      errors.push(`JSON 파싱 실패: ${file}`);
    }
  }
}

if (errors.length) {
  console.error(errors.slice(0, 100).join("\n"));
  process.exit(1);
}
console.log(`공개 경계 검사 통과: ${files.length}개 파일`);
