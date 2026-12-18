import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "../scripts/collect-trades.mjs";

test("skipped months do not mask repeated connect timeouts", async () => {
  let attempted = 0;
  const items = Array.from({ length: 100 }, (_, i) => i);
  const result = await pool(items, 3, async (i) => {
    if (i % 4 !== 0) return false;
    attempted++;
    throw new Error("UND_ERR_CONNECT_TIMEOUT");
  });
  assert.equal(result.ok, 0);
  assert.equal(result.aborted, true);
  assert.ok(attempted < 20);
});

test("a fetched success prevents connect-timeout abort", async () => {
  const result = await pool([0, 1, 2, 3, 4, 5, 6, 7], 1, async (i) => {
    if (i === 0) return true;
    throw new Error("UND_ERR_CONNECT_TIMEOUT");
  });
  assert.equal(result.ok, 1);
  assert.equal(result.aborted, false);
});
