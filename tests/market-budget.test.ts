import assert from "node:assert/strict";
import {mkdtemp, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {reserveOneBoundCall} from "../src/lib/market-budget";

test("concurrent OneBound reservations share the finite budget in the local database", async () => {
  const dir = await mkdtemp(join(tmpdir(), "yupin-market-"));
  delete process.env.DATABASE_URL;
  delete process.env.VERCEL;
  process.env.YUPIN_SQLITE = join(dir, "shop.sqlite3");
  process.env.ONEBOUND_MAX_CALLS = "2";
  try {
    const results = await Promise.all(Array.from({length: 5}, () => reserveOneBoundCall()));
    assert.equal(results.filter(Boolean).length, 2);
    assert.equal(await reserveOneBoundCall(), false);
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});
