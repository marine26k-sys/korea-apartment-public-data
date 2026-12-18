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
