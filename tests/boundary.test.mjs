import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { parseTrade } from "../shared/rtms-parse.mjs";

test("공개 경계 검사를 통과한다", () => {
  const out = execFileSync(process.execPath, ["scripts/check-public-boundary.mjs"], { encoding: "utf8" });
  assert.match(out, /통과/);
});

test("국토부 지번 본번·부번을 수집 스키마에 보존한다", () => {
  const [item] = parseTrade(`<response><body><items><item>
    <aptNm>예시아파트</aptNm><umdNm>예시동</umdNm>
    <bonbun>0028</bonbun><bubun>0001</bubun>
    <excluUseAr>84.5</excluUseAr><dealAmount>82,500</dealAmount>
    <dealYear>2026</dealYear><dealMonth>12</dealMonth><dealDay>3</dealDay>
    <floor>7</floor><buildYear>2015</buildYear><dealingGbn>중개거래</dealingGbn>
  </item></items></body></response>`, "202612");
  assert.equal(item.bonbun, "0028");
  assert.equal(item.bubun, "0001");
});

test("국토부 aptDong(동)을 공백 제거해 dong으로 추출하고 빈 값·없는 태그는 키를 생략한다", () => {
  const itemXml = (aptDong) => `<response><body><items><item>
    <aptNm>예시아파트</aptNm><umdNm>예시동</umdNm>
    <excluUseAr>84.5</excluUseAr><dealAmount>82,500</dealAmount>
    <dealYear>2026</dealYear><dealMonth>12</dealMonth><dealDay>3</dealDay>
    <floor>7</floor><buildYear>2015</buildYear><dealingGbn>중개거래</dealingGbn>
    ${aptDong === undefined ? "" : `<aptDong>${aptDong}</aptDong>`}
  </item></items></body></response>`;
  const parse = (aptDong) => parseTrade(itemXml(aptDong), "202612")[0];
  assert.equal(parse("103동").dong, "103동");
  assert.equal(parse(" 108동 ").dong, "108동"); // 앞뒤 공백 제거
  assert.equal("dong" in parse(""), false); // 빈 태그 → 필드 생략(정적 JSON 용량 절약)
  assert.equal("dong" in parse("   "), false);
  assert.equal("dong" in parse(undefined), false); // aptDong 태그 자체가 없는 응답(등기 전 거래 등)
});

import {preserveTradeFirstSeen} from '../shared/trade-first-seen.mjs';

test('지번 추가 시 기존 시각과 미기록 상태를 보존하고 추가 중복만 신규로 표시한다',()=>{
  const old={apt:'예시',amt:4.3}, row={...old,bonbun:'1448',bubun:'0000'};
  const result=preserveTradeFirstSeen([{...old,firstSeenAt:'old'},old],[row,row,row],'now');
  assert.deepEqual(result,[{...row,firstSeenAt:'old'},row,{...row,firstSeenAt:'now'}]);
});

test('정확한 지번을 먼저 배정하고 다른 지번, 모호한 거래와 가격 변경을 구분한다',()=>{
  const old={apt:'예시',amt:4.3,firstSeenAt:'old'};
  const a={apt:'예시',amt:4.3,bonbun:'1'}, b={...a,bonbun:'2'};
  const times=(prev,rows)=>preserveTradeFirstSeen(prev,rows,'now').map(x=>x.firstSeenAt);
  assert.deepEqual(times([old,{...a,firstSeenAt:'exact'}],[b,a]),['old','exact']);
  assert.deepEqual(times([old],[a,b]),['now','now']);
  assert.deepEqual(times([a],[b]),['now']);
  assert.deepEqual(times([old],[{...a,amt:5}]),['now']);
});
