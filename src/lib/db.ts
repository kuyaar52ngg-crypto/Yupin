import {chmodSync,mkdirSync} from "node:fs";
import {dirname} from "node:path";
import {DatabaseSync, type SQLInputValue} from "node:sqlite";
import {Pool, type PoolClient} from "pg";

export type Values = SQLInputValue[];
export interface DB {
  all<T>(sql: string, ...values: Values): Promise<T[]>;
  run(sql: string, ...values: Values): Promise<number>;
}
export async function one<T>(db: DB, sql: string, ...values: Values) {
  return (await db.all<T>(sql, ...values))[0];
}
const schema = [
  "CREATE TABLE IF NOT EXISTS employees (username TEXT PRIMARY KEY, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('buyer','operator')), enabled INTEGER NOT NULL DEFAULT 1)",
  "CREATE TABLE IF NOT EXISTS staff_sessions (digest TEXT PRIMARY KEY, username TEXT NOT NULL, expires TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS storefront_images (id TEXT PRIMARY KEY, image BINARY NOT NULL)",
  "CREATE TABLE IF NOT EXISTS categories (name TEXT PRIMARY KEY)",
  "CREATE TABLE IF NOT EXISTS products (id IDENTITY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>0), description TEXT NOT NULL, category TEXT NOT NULL DEFAULT '', published INTEGER NOT NULL DEFAULT 0, version TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, product_id INTEGER REFERENCES products(id) ON DELETE CASCADE, owner TEXT, position INTEGER NOT NULL, \"full\" BINARY NOT NULL, thumb BINARY NOT NULL, created_at TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS photos_product ON photos(product_id,position)",
  "CREATE TABLE IF NOT EXISTS orders (id IDENTITY, token TEXT NOT NULL UNIQUE, request_id TEXT NOT NULL UNIQUE, fingerprint TEXT NOT NULL, name TEXT NOT NULL, contact_type TEXT NOT NULL, contact TEXT NOT NULL, total BIGINT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL, items TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS orders_status ON orders(status)",
  "CREATE TABLE IF NOT EXISTS customers (id IDENTITY, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS customer_identities (subject TEXT PRIMARY KEY, customer_id INTEGER NOT NULL UNIQUE REFERENCES customers(id) ON DELETE CASCADE)",
  "CREATE TABLE IF NOT EXISTS customer_sessions (digest TEXT PRIMARY KEY, customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE, expires TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS customer_orders (order_id INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE, customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE)",
  "CREATE INDEX IF NOT EXISTS customer_orders_owner ON customer_orders(customer_id,order_id)",
  "CREATE TABLE IF NOT EXISTS buyer_sessions (digest TEXT PRIMARY KEY, expires TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS excel_batches (id TEXT PRIMARY KEY, owner TEXT NOT NULL, created_at TEXT NOT NULL, rows TEXT NOT NULL, result TEXT)",
  "CREATE TABLE IF NOT EXISTS discussions (id IDENTITY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, role TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL, request_id TEXT NOT NULL, UNIQUE(order_id,role,request_id))",
  "CREATE INDEX IF NOT EXISTS discussion_order ON discussions(order_id,id)",
  "CREATE TABLE IF NOT EXISTS product_requests (id IDENTITY, token TEXT NOT NULL UNIQUE, customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL, url TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, color TEXT NOT NULL, size TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 999), notes TEXT NOT NULL, name TEXT NOT NULL, contact_type TEXT NOT NULL, contact TEXT NOT NULL, total INTEGER CHECK(total>0), offer_version INTEGER NOT NULL DEFAULT 0, order_id INTEGER UNIQUE REFERENCES orders(id), created_at TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS product_requests_customer ON product_requests(customer_id,id)",
  "CREATE TABLE IF NOT EXISTS request_messages (id IDENTITY, product_request_id INTEGER NOT NULL REFERENCES product_requests(id) ON DELETE CASCADE, role TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL, request_id TEXT NOT NULL, UNIQUE(product_request_id,role,request_id))",
  "CREATE INDEX IF NOT EXISTS request_messages_request ON request_messages(product_request_id,id)",
  "CREATE TABLE IF NOT EXISTS chat_imports (digest TEXT PRIMARY KEY, order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id), source TEXT NOT NULL, messages TEXT NOT NULL)",
];
const globalDB = globalThis as typeof globalThis & { yupinDB?: Promise<Store> };
interface Store { db: DB; transaction<T>(work: (tx: DB) => Promise<T>): Promise<T> }

function sqliteAPI(connection: DatabaseSync): DB {
  return {
    async all<T>(sql: string, ...values: Values) {return connection.prepare(sql).all(...values) as T[];},
    async run(sql, ...values) {return Number(connection.prepare(sql).run(...values).changes);},
  };
}
function pgAPI(connection: Pool | PoolClient): DB {
  function statement(sql: string) {
    let index = 0;
    return sql.replaceAll("?", () => "$" + ++index);
  }
  return {
    async all<T>(sql: string, ...values: Values) {return (await connection.query(statement(sql), values)).rows as T[];},
    async run(sql, ...values) {return (await connection.query(statement(sql), values)).rowCount ?? 0;},
  };
}
async function open(): Promise<Store> {
  if (process.env.DATABASE_URL) {
    let connectionString = process.env.DATABASE_URL;
    const ca = process.env.DATABASE_CA;
    if (ca) {
      // pg replaces the entire ssl object when the URL specifies SSL options.
      const url = new URL(connectionString);
      for (const key of ["sslmode", "ssl", "sslrootcert", "sslkey", "sslcert"]) url.searchParams.delete(key);
      connectionString = url.href;
    }
    const pool = new Pool({connectionString, max:4, ...(ca ? {ssl:{ca, rejectUnauthorized:true}} : {})});
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(705001)");
      for (const sql of schema) await client.query(sql.replace("IDENTITY", "INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY").replaceAll("BINARY", "BYTEA"));
      await client.query("ALTER TABLE customer_identities ENABLE ROW LEVEL SECURITY");
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {client.release();}
    return {
      db:pgAPI(pool),
      async transaction(work) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          // These short writes preserve checkout, inventory and import ordering across instances.
          await client.query("SELECT pg_advisory_xact_lock(705001)");
          const result = await work(pgAPI(client));
          await client.query("COMMIT");
          return result;
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        } finally {client.release();}
      },
    };
  }
  if (process.env.VERCEL) throw new Error("Для Vercel задайте DATABASE_URL.");
  const filename = process.env.YUPIN_SQLITE ?? ".local/yupin-next.sqlite3";
  mkdirSync(dirname(filename), {recursive:true, mode:0o700});
  const connection = new DatabaseSync(filename, {timeout:5000, enableForeignKeyConstraints:true});
  chmodSync(filename,0o600);
  connection.exec("PRAGMA journal_mode=WAL");
  for (const sql of schema) connection.exec(sql.replace("IDENTITY","INTEGER PRIMARY KEY AUTOINCREMENT").replaceAll("BINARY","BLOB"));
  const writer = sqliteAPI(connection);
  const reader = sqliteAPI(new DatabaseSync(filename, {readOnly:true, timeout:5000}));
  let pending: Promise<unknown> = Promise.resolve();
  return {
    db:reader,
    transaction(work) {
      const result = pending.then(async () => {
        connection.exec("BEGIN IMMEDIATE");
        try {
          const value = await work(writer);
          connection.exec("COMMIT");
          return value;
        } catch (error) {
          connection.exec("ROLLBACK");
          throw error;
        }
      });
      pending = result.catch(() => {});
      return result;
    },
  };
}

export function store() {
  return globalDB.yupinDB ??= open().catch(error => {
    delete globalDB.yupinDB;
    throw error;
  });
}
export const now = () => new Date().toISOString();
