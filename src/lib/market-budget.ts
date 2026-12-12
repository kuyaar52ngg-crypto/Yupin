import {store, type DB} from "./db";

const counter = "market.onebound.attempts";

async function consumeOneBoundCall(db: DB, maxCalls: number): Promise<boolean> {
  const changed = await db.run(
    "INSERT INTO settings (key, value) VALUES (?, '1') " +
    "ON CONFLICT (key) DO UPDATE SET value = CAST(CAST(settings.value AS INTEGER) + 1 AS TEXT) " +
    "WHERE CAST(settings.value AS INTEGER) < ?",
    counter, maxCalls,
  );
  return changed === 1;
}

export async function reserveOneBoundCall(): Promise<boolean> {
  const limit = process.env.ONEBOUND_MAX_CALLS;
  if (!limit || !/^[1-9]\d{0,7}$/.test(limit)) return false;
  const {transaction} = await store();
  return transaction((db) => consumeOneBoundCall(db, Number(limit)));
}
