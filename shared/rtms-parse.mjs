import {fetchAllRtmsPages} from './rtms-pages.mjs';
// 국토교통부 실거래 XML 파싱 유틸.
// 전용면적을 공급평형으로 환산하기 위한 기준점이다.
const PY_ANCHORS = [
  [29, 14], [37, 15], [39, 18], [49, 21], [50, 21], [53, 21],
  [59, 25], [60, 25], [63, 26], [68, 28], [76, 31], [77, 31],
  [84, 33],
  [95, 39], [97, 39], [99, 39], [105, 41], [109, 44],
  [110, 44], [113, 44], [114, 44], [116, 44], [119, 46],
  [125, 49], [130, 50], [135, 50], [140, 57], [145, 57],
  [150, 59], [155, 59], [160, 62], [165, 62], [167, 63],
];
export function areaToPy(area) {
  if (!area || area <= 0) return 0;
  const A = PY_ANCHORS;
  if (area <= A[0][0]) {
    const [a0, p0] = A[0], [a1, p1] = A[1];
    return Math.round(p0 + ((area - a0) * (p1 - p0)) / (a1 - a0));
  }
  for (let i = 0; i < A.length - 1; i++) {
    const [a0, p0] = A[i], [a1, p1] = A[i + 1];
    if (area >= a0 && area <= a1) return Math.round(p0 + ((area - a0) * (p1 - p0)) / (a1 - a0));
  }
  const [a0, p0] = A[A.length - 2], [a1, p1] = A[A.length - 1];
  const slope = (p1 - p0) / (a1 - a0);
  return Math.round(p1 + (area - a1) * slope);
}

export function xtag(b, name) {
  const m = b.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}\\s*>`));
  return m ? m[1].trim() : "";
}
export const R1 = (x) => Math.round(x * 10) / 10;

// 국토교통부 원본의 지번 본번/부번 코드. 응답에 있을 때만 저장해 기존 스키마와 맞춘다.
function lotCodes(b) {
  const bonbun = xtag(b, "bonbun");
  const bubun = xtag(b, "bubun");
  return bonbun || bubun ? { bonbun, bubun } : {};
}

export function parseTrade(xml, ymFallback) {
  const items = [];
  const re = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item\s*>/g;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const amtRaw = xtag(b, "dealAmount").replace(/,/g, "");
    if (!amtRaw) continue;
    if (xtag(b, "cdealType") === "O") continue;
    const area = parseFloat(xtag(b, "excluUseAr")) || 0;
    const item = {
      apt: xtag(b, "aptNm"), umd: xtag(b, "umdNm"), ...lotCodes(b), area, py: areaToPy(Math.round(area)),
      amt: R1(parseInt(amtRaw, 10) / 10000),
      ym: (xtag(b, "dealYear") + xtag(b, "dealMonth").padStart(2, "0")) || ymFallback,
      d: xtag(b, "dealDay").padStart(2, "0"), floor: xtag(b, "floor"), build: xtag(b, "buildYear"),
      direct: xtag(b, "dealingGbn").includes("직") ? 1 : 0,
    };
    // 국토부 매매 API(RTMSDataSvcAptTradeDev)는 등기 완료 거래에만 동(aptDong)을 준다.
    // 값이 비어 있거나 태그가 없으면 키를 넣지 않아 정적 JSON 용량을 늘리지 않는다(xtag가 앞뒤 공백을 제거한다).
    const aptDong = xtag(b, "aptDong");
    if (aptDong) item.dong = aptDong;
    items.push(item);
  }
  return items;
}

export function parsePresale(xml, ymFallback) {
  const items = [];
  const re = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item\s*>/g;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const amtRaw = xtag(b, "dealAmount").replace(/,/g, "");
    if (!amtRaw) continue;
    if (xtag(b, "cdealType") === "O") continue;
    const apt = xtag(b, "aptNm");
    if (!apt) continue;
    const area = parseFloat(xtag(b, "excluUseAr")) || 0;
    const gbn = xtag(b, "ownershipGbn");
    items.push({
      apt, umd: xtag(b, "umdNm"), ...lotCodes(b), area, py: areaToPy(Math.round(area)),
      amt: R1(parseInt(amtRaw, 10) / 10000),
      ym: (xtag(b, "dealYear") + xtag(b, "dealMonth").padStart(2, "0")) || ymFallback,
      d: xtag(b, "dealDay").padStart(2, "0"), floor: xtag(b, "floor"),
      ownership: gbn === "분" ? "분양권" : gbn === "입" ? "입주권" : "",
      direct: xtag(b, "dealingGbn").includes("직") ? 1 : 0,
    });
  }
  return items;
}

export function parseRent(xml, ymFallback) {
  const items = [];
  const re = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item\s*>/g;
  let m;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const apt = xtag(b, "aptNm");
    if (!apt) continue;
    const depositRaw = xtag(b, "deposit").replace(/,/g, "");
    if (!depositRaw) continue;
    const monthlyRentRaw = xtag(b, "monthlyRent").replace(/,/g, "");
    if (monthlyRentRaw && parseInt(monthlyRentRaw, 10) > 0) continue;
    const area = parseFloat(xtag(b, "excluUseAr")) || 0;
    items.push({
      apt, umd: xtag(b, "umdNm"), ...lotCodes(b), area, py: areaToPy(Math.round(area)),
      amt: R1(parseInt(depositRaw, 10) / 10000),
      ym: (xtag(b, "dealYear") + xtag(b, "dealMonth").padStart(2, "0")) || ymFallback,
      d: xtag(b, "dealDay").padStart(2, "0"), floor: xtag(b, "floor"), build: xtag(b, "buildYear"),
    });
  }
  return items;
}

// 응답 실패 판정: 거래 항목이나 정상 빈 응답이 아니면 resultCode로 오류를 구분한다.
export function rtmsFailed(t) {
  if (!t) return true;
  if (/<item[\s>]/.test(t)) return false;                        // 거래 데이터가 실제로 들어있음
  if (/<totalCount>\s*0\s*<\/totalCount>/.test(t)) return false; // 거래가 정말 없는 달(정상 빈 응답)
  const m = t.match(/<resultCode>\s*([^<]*?)\s*<\/resultCode>/);
  if (m) return m[1].replace(/^0+/, "") !== "";                  // 00/000/0 만 정상, 그 외는 오류코드
  return true;                                                   // header도 resultCode도 없는 이상한 응답
}

// 실패 응답의 코드와 메시지를 로그용으로 요약한다.
function describeFailure(t, e) {
  if (e) {
    if (e.name === "TimeoutError" || e.name === "AbortError") return "timeout";
    // 네트워크 오류의 세부 원인이 있으면 함께 남긴다.
    const cause = e.cause ? ` (${e.cause.code || e.cause.message || e.cause})` : "";
    return `${e.message}${cause}`;
  }
  if (!t) return "empty response";
  const code = t.match(/<resultCode>\s*([^<]*?)\s*<\/resultCode>/)?.[1];
  const msg = t.match(/<resultMsg>\s*([^<]*?)\s*<\/resultMsg>/)?.[1];
  if (code || msg) return `resultCode=${code || "?"} resultMsg=${msg || "?"}`;
  return t.slice(0, 120).replace(/\s+/g, " ");
}

export function fetchText(rtmsUrl,key,lawd,ym,retries=2,timeoutMs=20000){return fetchAllRtmsPages((page,size)=>fetchTextPage(rtmsUrl,key,lawd,ym,retries,timeoutMs,page,size));}
async function fetchTextPage(rtmsUrl, key, lawd, ym, retries, timeoutMs, page, size) {
  let lastInfo = "";
  for (let i = 0; i <= retries; i++) {
    try {
      // 응답이 없을 때 작업이 무기한 멈추지 않도록 제한 시간을 둔다.
      const r = await fetch(`${rtmsUrl}?serviceKey=${encodeURIComponent(key)}&LAWD_CD=${lawd}&DEAL_YMD=${ym}&numOfRows=${size}&pageNo=${page}`, {
        signal: AbortSignal.timeout(timeoutMs),
      });
      const t = await r.text();
      if (!rtmsFailed(t)) return { text: t, failed: false };
      lastInfo = describeFailure(t);
      if (i === retries) return { text: t || "", failed: true, info: lastInfo };
    } catch (e) {
      lastInfo = describeFailure(null, e); // 타임아웃(AbortError)도 여기서 실패로 잡혀 재시도됨
      if (i === retries) return { text: "", failed: true, info: lastInfo };
    }
    await new Promise((res) => setTimeout(res, 400 * (i + 1)));
  }
  return { text: "", failed: true, info: lastInfo };
}
