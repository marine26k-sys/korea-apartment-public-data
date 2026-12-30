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
  ".github/workflows/collect-reb-prices.yml",
  ".github/workflows/collect-reb-index.yml",
  ".github/workflows/collect-lh-sale.yml",
  ".github/workflows/collect-move-in.yml",
  ".github/workflows/validate.yml",
  "scripts/collect-trades.mjs",
  "scripts/collect-cheongyak.py",
  "scripts/collect-lh-sale.py",
  "scripts/collect-move-in.mjs",
  "scripts/collect-move-in-history.mjs",
  "scripts/collect-reb-apartment-prices.mjs",
  "scripts/collect-reb-weekly-index.mjs",
  "scripts/reb-release-date.mjs",
  "scripts/build-manifest.mjs",
  "scripts/check-public-boundary.mjs",
  "shared/regions.mjs",
  "shared/reb-districts.mjs",
  "shared/rtms-parse.mjs",
  "shared/rtms-pages.mjs",
  "shared/trade-integrity.mjs",
  "shared/trade-batch-policy.mjs",
  "shared/trade-first-seen.mjs",
  "tests/boundary.test.mjs",
  "tests/collect-trades-pool.test.mjs",
  "data/cheongyak.json",
  "data/lh-sale.json",
  "data/move-in.json",
  "data/reb-apartment-prices.json",
  "data/reb-weekly-index.json",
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
// bonbun/bubun은 국토교통부 실거래 원본의 지번 본번/부번 코드, dong은 등기 완료 매매에 오는 동(aptDong)이다.
const tradeKeys = new Set(["apt", "umd", "bonbun", "bubun", "area", "py", "amt", "ym", "d", "floor", "build", "direct", "ownership", "firstSeenAt", "dong"]);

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
// 같은 오류가 수천 줄 반복되지 않도록 종류별로 묶어 건수와 대표 예시만 남긴다.
const errorGroups = new Map();
let errorCount = 0;
function addError(group, example) {
  errorCount += 1;
  const entry = errorGroups.get(group) || { count: 0, examples: [] };
  entry.count += 1;
  if (example && entry.examples.length < 3 && !entry.examples.includes(example)) entry.examples.push(example);
  errorGroups.set(group, entry);
}
for (const file of files) {
  if (!allowedFiles.has(file) && !allowedData.test(file)) addError("허용되지 않은 경로", file);
  const text = await readFile(path.join(root, file), "utf8").catch(() => "");
  // 검사 스크립트 자체의 금지어 목록은 검사 대상에서 제외한다.
  if (file !== "scripts/check-public-boundary.mjs" && file !== "tests/boundary.test.mjs") {
    for (const pattern of forbidden) {
      if (pattern.test(file) || pattern.test(text)) addError(`금지 항목 ${pattern}`, file);
    }
  }
  if (allowedData.test(file)) {
    try {
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed.items)) addError("items 배열 없음", file);
      for (const item of parsed.items || []) {
        for (const key of Object.keys(item)) {
          if (!tradeKeys.has(key)) addError(`허용되지 않은 실거래 필드 ${key}`, file);
        }
      }
    } catch {
      addError("JSON 파싱 실패", file);
    }
  }
}

if (errorCount) {
  const lines = [...errorGroups.entries()].slice(0, 30).map(([group, entry]) =>
    `${group}: ${entry.count}건${entry.examples.length ? ` (예: ${entry.examples.join(", ")})` : ""}`);
  if (errorGroups.size > lines.length) lines.push(`그 외 오류 종류 ${errorGroups.size - lines.length}개 생략`);
  lines.push(`공개 경계 검사 실패: 총 ${errorCount}건, 오류 종류 ${errorGroups.size}개`);
  console.error(lines.join("\n"));
  process.exit(1);
}
console.log(`공개 경계 검사 통과: ${files.length}개 파일`);
