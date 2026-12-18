import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

test("공개 경계 검사를 통과한다", () => {
  const out = execFileSync(process.execPath, ["scripts/check-public-boundary.mjs"], { encoding: "utf8" });
  assert.match(out, /통과/);
});
