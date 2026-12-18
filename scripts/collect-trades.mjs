#!/usr/bin/env node
// 국토교통부 실거래(매매/분양권/전월세) 월별 데이터를 지원 지역 전체(서울·경기·인천·부산)에 대해 수집해
// data/<kind>/<lawd>/<ym>.json 으로 저장한다. 원본 면적을 그대로 저장하며 별도 교정은 하지 않는다.
//
// 사용법:
//   DATA_GO_KR_KEY=xxx node scripts/collect-trades.mjs [--kinds=analyze,presale,rent] [--months=73] [--refresh=4] [--force=true] [--only=11680]
//
// - months: 오늘 기준 과거 몇 개월치를 확보할지 (기본 73 = 5년 전 기준월 + 직전 거래월 여유 12개월)
// - refresh: 최근 N개월은 이미 파일이 있어도 항상 다시 조회 (실거래 신고 지연으로 뒤늦게 채워지는 값을 잡기 위함,
//   정기 배치는 하루 세 번(한국시간 05:07·12:07·18:07) 최근 4개월을 다시 확인한다)
// - force: 전체를 무조건 재수집 (최초 백필 재실행 등)
// - only: 특정 지역 코드만 (콤마 구분) — 디버그/부분 재수집용

import { inspectTradeMonth } from '../shared/trade-integrity.mjs';
import { mkdir, writeFile, readFile, access, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { recentTradeMonths, coversFullTradeBatch, TRADE_HISTORY_MONTHS } from "../shared/trade-batch-policy.mjs";
import { ALL_LAWDS, SPLIT_REGIONS } from "../shared/regions.mjs";
import { fetchText, parseTrade, parsePresale, parseRent } from "../shared/rtms-parse.mjs";
import { preserveTradeFirstSeen } from "../shared/trade-first-seen.mjs";

// 수집 도중 중단돼도 그때까지 받은 데이터가 남도록 종류마다 중간 커밋한다.
const PUSH_RETRIES = 5;

function pushWithRetry() {
  for (let attempt = 1; attempt <= PUSH_RETRIES; attempt++) {
    try {
      execSync("git push", { stdio: "inherit" });
      return;
    } catch (e) {
      if (attempt === PUSH_RETRIES) throw e;
      console.error(`  push 거절됨, fetch+rebase 후 재시도 (${attempt}/${PUSH_RETRIES})`);
      execSync("git fetch origin main", { stdio: "inherit" });
      execSync("git rebase origin/main", { stdio: "inherit" });
    }
  }
}

function commitProgress(message) {
  try {
    // 아직 한 건도 성공 못 해서 폴더 자체가 없는 kind가 섞여 있으면 git add가 그 경로에서
    // "pathspec did not match any files"로 죽어버리므로(exit 128), 존재하는 디렉토리만 add
    const paths = ["data/analyze", "data/presale", "data/rent", "data/trade-batch-status.json", "data/manifest.json"].filter((d) => existsSync(d));
    if (!paths.length) return;
    execSync(`git add ${paths.join(" ")}`, { stdio: "inherit" });
    const diff = execSync("git diff --cached --name-only").toString().trim();
    if (!diff) return; // 변경 없으면 커밋 안 함
    execSync(`git commit -m ${JSON.stringify(message)}`, { stdio: "inherit" });
    pushWithRetry();
    console.log(`  (중간 커밋 완료: ${message})`);
  } catch (e) {
    // 커밋 실패해도 데이터 수집 자체는 계속 진행 (다음 중간 커밋이나 워크플로의 always() 스텝이 재시도)
    console.error("  중간 커밋 실패(계속 진행):", e.message);
    // rebase 도중 충돌 등으로 중단된 상태면 다음 커밋을 위해 정리
    try { execSync("git rebase --abort", { stdio: "ignore" }); } catch {}
  }
}

const KIND_CONFIG = {
  analyze: { url: "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev", parse: parseTrade, dir: "data/analyze" },
  presale: { url: "https://apis.data.go.kr/1613000/RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade", parse: parsePresale, dir: "data/presale" },
  rent:    { url: "https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent", parse: parseRent, dir: "data/rent" },
};

function parseBoolean(value, name) {
  if (value === undefined) return false;
  if (value === true) return true;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "1", "yes"].includes(normalized)) return true;
  if (["false", "0", "no", ""].includes(normalized)) return false;
  throw new Error(`--${name} 값은 true 또는 false여야 합니다: ${value}`);
}

function parseCount(value, fallback, name, { min = 0, max = 120 } = {}) {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`--${name} 값은 ${min}~${max} 사이의 정수여야 합니다: ${value}`);
  }
  return parsed;
}

export function parseArgs(argv = process.argv.slice(2)) {
  const args = Object.fromEntries(argv.map((a) => {
    const [k, ...rest] = a.replace(/^--/, "").split("=");
    return [k, rest.length ? rest.join("=") : true];
  }));
  const kinds = args.kinds
    ? String(args.kinds).split(",").map((kind) => kind.trim()).filter(Boolean)
    : Object.keys(KIND_CONFIG);
  const unknownKinds = kinds.filter((kind) => !KIND_CONFIG[kind]);
  if (!kinds.length || unknownKinds.length) {
    throw new Error(`--kinds 값은 analyze,presale,rent 중 하나 이상이어야 합니다: ${args.kinds ?? ""}`);
  }
  return {
    kinds: [...new Set(kinds)],
    months: parseCount(args.months, TRADE_HISTORY_MONTHS, "months", { min: 1 }),
    refresh: parseCount(args.refresh, 4, "refresh"),
    force: parseBoolean(args.force, "force"),
    only: args.only ? String(args.only).split(",").map((v) => v.trim()).filter(Boolean) : null,
  };
}

const recentYms = recentTradeMonths;
async function exists(p) {
  try { await access(p); return true; } catch { return false; }
}

// 행정구역 개편 전후 코드 구간을 판단해 월별 결과를 병합한다.
function failInfo(...results) {
  return results.find((r) => r.failed)?.info || "unknown";
}

async function fetchMergedMonth(cfg, key, lawd, ym) {
  if (lawd.startsWith("IC-")) return fetchIncheonMonth(cfg, key, lawd.slice(3), ym);
  const prefix = Object.keys(SPLIT_REGIONS).find((p) => lawd.startsWith(p));
  if (!prefix) {
    const r = await fetchText(cfg.url, key, lawd, ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym);
  }
  const scfg = SPLIT_REGIONS[prefix];
  const gu = lawd.slice(prefix.length);
  const code = scfg.codes[gu];
  const dongs = scfg.dongs[gu];
  if (ym >= scfg.split) {
    const r = await fetchText(cfg.url, key, code, ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym);
  }
  const [rNew, rOld] = await Promise.all([fetchText(cfg.url, key, code, ym), fetchText(cfg.url, key, scfg.oldCode, ym)]);
  if (rNew.failed || rOld.failed) throw new Error(failInfo(rNew, rOld));
  const a = cfg.parse(rNew.text, ym);
  const b = cfg.parse(rOld.text, ym).filter((t) => dongs.includes(t.umd));
  const seen = new Set();
  const merged = [];
  for (const t of [...a, ...b]) {
    const k = `${t.apt}|${t.umd}|${t.area}|${t.amt}|${t.ym}|${t.d}|${t.floor}`;
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(t);
  }
  return merged;
}

async function fetchIncheonMonth(cfg, key, guName, ym) {
  const scfg = SPLIT_REGIONS["IC-"];
  const code = scfg.codes[guName];
  if (ym >= scfg.split) {
    const r = await fetchText(cfg.url, key, code, ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym);
  }
  if (guName === "제물포구") {
    const [c110, c140] = await Promise.all([fetchText(cfg.url, key, "28110", ym), fetchText(cfg.url, key, "28140", ym)]);
    if (c110.failed || c140.failed) throw new Error(failInfo(c110, c140));
    const mainland = cfg.parse(c110.text, ym).filter((t) => !scfg.islandDongs.includes(t.umd));
    const dong = cfg.parse(c140.text, ym);
    return [...mainland, ...dong];
  }
  if (guName === "영종구") {
    const r = await fetchText(cfg.url, key, "28110", ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym).filter((t) => scfg.islandDongs.includes(t.umd));
  }
  if (guName === "서해구") {
    const r = await fetchText(cfg.url, key, "28260", ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym).filter((t) => !scfg.geomdanDongs.includes(t.umd));
  }
  if (guName === "검단구") {
    const r = await fetchText(cfg.url, key, "28260", ym);
    if (r.failed) throw new Error(failInfo(r));
    return cfg.parse(r.text, ym).filter((t) => scfg.geomdanDongs.includes(t.umd));
  }
  throw new Error(`알 수 없는 인천 구: ${guName}`);
}

// 동시 실행 개수 제한 큐 (data.go.kr에 과도한 동시요청 방지)
// 성공이 한 건도 없이 연결 타임아웃만 이어지면 API 접속 자체가 막힌 것으로 보고
// 남은 작업을 버리고 빨리 종료한다. 전 지역을 같은 방식으로 재시도하면 몇 시간만 낭비된다.
export async function pool(items, limit, worker) {
  let i = 0, ok = 0, fail = 0, aborted = false;
  async function run() {
    while (!aborted && i < items.length) {
      const idx = i++;
      try {
        // 이미 있는 과거월 스킵(false)은 API 성공으로 세지 않는다. 스킵을 성공으로 세면
        // 연결 타임아웃만 이어져도 조기 종료 조건이 영원히 성립하지 않는다.
        if (await worker(items[idx]) !== false) ok++;
      }
      catch (e) {
        fail++;
        console.error("  실패:", items[idx], e.message);
        if (ok === 0 && fail >= 6 && /UND_ERR_CONNECT_TIMEOUT|fetch failed/.test(e.message)) {
          aborted = true;
          console.error("  성공 없이 연결 실패만 이어져 남은 수집을 중단합니다. API 접속 경로를 확인하세요.");
        }
      }
    }
  }
  await Promise.all(Array.from({ length: limit }, run));
  return { ok, fail, aborted };
}

async function main() {
  const startedAt = new Date().toISOString();
  const opt = parseArgs();
  const key = process.env.DATA_GO_KR_KEY;
  if (!key) { console.error("DATA_GO_KR_KEY 환경변수가 없습니다."); process.exit(1); }

  const lawds = opt.only || ALL_LAWDS;
  const yms = recentYms(opt.months);
  const refreshSet = new Set(yms.slice(0, opt.refresh)); // 최신 N개월
  const failedMonths=[];
  const failedKinds = []; // 실패가 한 건이라도 있었던 kind — 끝에서 실행 결과를 실패로 표시하는 데 씀

  for (const kind of opt.kinds) {
    const cfg = KIND_CONFIG[kind];
    if (!cfg) { console.error(`알 수 없는 kind: ${kind}`); continue; }
    console.log(`\n=== ${kind} 수집 시작 (지역 ${lawds.length}개 × 최대 ${yms.length}개월) ===`);

    const tasks = [];
    for (const lawd of lawds) {
      for (const ym of yms) {
        tasks.push({ lawd, ym });
      }
    }

    // 공공데이터 API 동시 요청 제한을 피하기 위해 동시 실행 수를 3으로 제한한다.
    const { ok, fail } = await pool(tasks, 3, async ({ lawd, ym }) => {
      const dir = path.join(cfg.dir, lawd);
      const file = path.join(dir, `${ym}.json`);
      if (!opt.force && !refreshSet.has(ym) && (await exists(file))) return false; // 과거월 + 이미 있음 → 스킵

      // 실패 사유(resultCode 등)를 그대로 던져 로그에 남긴다 — 실패는 파일을 안 남겨서 다음 실행 때 재시도됨
      let items;
      for(let attempt=0;attempt<2;attempt++){
        try{
          items=await fetchMergedMonth(cfg,key,lawd,ym);
          const {zeroDeposits}=inspectTradeMonth(kind,ym,items);
          if(zeroDeposits) console.warn(`${kind} ${lawd} ${ym}: 보증금 0 표시 ${zeroDeposits}건 확인 필요`);
          break;
        }
        catch(error){if(attempt===1){failedMonths.push({kind,lawd,ym});throw error;}console.warn(`${kind} ${lawd} ${ym}: 30초 후 재시도`);await new Promise(resolve=>setTimeout(resolve,30000));}
      }

      await mkdir(dir, { recursive: true });
      let previousItems=[];
      try{
        const previous=JSON.parse(await readFile(file,"utf8"));
        if(Array.isArray(previous?.items))previousItems=previous.items;
      }catch{}
      const collectedAt=new Date().toISOString();
      items=preserveTradeFirstSeen(previousItems,items,collectedAt);
      const temp=file+".tmp";
      await writeFile(temp, JSON.stringify({ ym, items, updatedAt: collectedAt }));
      await rename(temp,file);
    });
    console.log(`${kind}: 성공 ${ok}건, 실패 ${fail}건 (총 ${tasks.length}건 중 스킵 제외)`);
    if (fail > 0) failedKinds.push(`${kind} ${fail}건`);

    // 종류별 중간 결과를 보존한다.
    commitProgress(`chore: ${kind} 실거래 배치 수집 중간 커밋 ${new Date().toISOString()} [skip ci]`);
  }

  await mkdir('data', { recursive: true });
  await writeFile('data/trade-batch-status.json',JSON.stringify({startedAt,fullScope:coversFullTradeBatch(opt),kinds:opt.kinds,months:opt.months,refresh:opt.refresh,force:opt.force,only:opt.only,finishedAt:new Date().toISOString(),status:failedKinds.length?'partial_failure':'success',failedMonths,failedSteps:failedKinds}));
  commitProgress(`chore: 실거래 수집 상태 갱신 ${new Date().toISOString()}`);

  // 실패가 있으면 종료 코드로 표시해 자동 실행 결과를 실패로 남긴다.
  if (failedKinds.length) {
    console.error(`\n⚠️  수집 실패가 있습니다 (${failedKinds.join(", ")}) — 실패한 달은 다음 실행 때 자동 재시도됩니다. 바로 채우려면 이 워크플로를 다시 실행하세요.`);
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((e) => {
    console.error(e);
    commitProgress(`chore: 실거래 배치 수집 중단 시점까지 커밋 ${new Date().toISOString()}`); // 죽기 직전까지라도 커밋
    process.exit(1);
  });
}
