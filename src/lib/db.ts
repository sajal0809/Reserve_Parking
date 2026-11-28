import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Tiny database layer.
 * - DATABASE_URL set  → real PostgreSQL (Supabase) via postgres.js
 * - DATABASE_URL unset → embedded PostgreSQL (PGlite) stored in ./.data/pglite, auto-migrated + seeded.
 *   That lets you run `npm run dev` with zero setup.
 */

export type Row = Record<string, unknown>;
export interface Queryable {
  query<T = Row>(text: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  kind: "postgres" | "pglite";
}

type GlobalWithDb = typeof globalThis & { __rpDb?: Promise<Db> };
const g = globalThis as GlobalWithDb;

export function getDb(): Promise<Db> {
  if (!g.__rpDb) {
    g.__rpDb = (process.env.DATABASE_URL ? connectPostgres(process.env.DATABASE_URL) : connectPglite()).catch((e) => {
      g.__rpDb = undefined;
      throw e;
    });
  }
  return g.__rpDb;
}

async function connectPostgres(url: string): Promise<Db> {
  const { default: postgres } = await import("postgres");
  // prepare:false keeps it compatible with Supabase's transaction pooler (port 6543).
  const sql = postgres(url, { prepare: false, max: Number(process.env.DB_POOL_MAX ?? 5), idle_timeout: 20 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const wrap = (s: any): Queryable => ({
    async query<T>(text: string, params: unknown[] = []) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (await (s as any).unsafe(text, params)) as T[];
    },
  });
  const base = wrap(sql);
  return {
    kind: "postgres",
    query: base.query,
    async tx(fn) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (await sql.begin((t: any) => fn(wrap(t)))) as any;
    },
  };
}

async function connectPglite(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { btree_gist } = await import("@electric-sql/pglite/contrib/btree_gist");
  const dir = process.env.PGLITE_DIR ?? path.join(process.cwd(), ".data", "pglite");
  const memory = dir === "memory://";
  if (!memory) fs.mkdirSync(dir, { recursive: true });
  const pg = await PGlite.create(memory ? undefined : dir, { extensions: { btree_gist } });
  await migrate((sql) => pg.exec(sql).then(() => undefined), async (t, p) => (await pg.query(t, p)).rows as Row[]);
  const q: Queryable = {
    async query<T>(text: string, params: unknown[] = []) {
      return (await pg.query(text, params)).rows as T[];
    },
  };
  return {
    kind: "pglite",
    query: q.query,
    async tx(fn) {
      return pg.transaction((t) =>
        fn({
          async query<T>(text: string, params: unknown[] = []) {
            return (await t.query(text, params)).rows as T[];
          },
        }),
      );
    },
  };
}

/** Applies db/migrations/*.sql in order (once each), then db/seed.sql. Used for local PGlite and `npm run db:migrate`. */
export async function migrate(exec: (sql: string) => Promise<void>, query: (t: string, p?: unknown[]) => Promise<Row[]>, seed = true) {
  const root = process.env.RP_ROOT ?? process.cwd();
  await exec(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await query(`select name from schema_migrations`)).map((r) => String(r.name)));
  const dir = path.join(root, "db", "migrations");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(file)) continue;
    await exec(fs.readFileSync(path.join(dir, file), "utf8"));
    await query(`insert into schema_migrations (name) values ($1)`, [file]);
  }
  if (seed && process.env.RP_SEED !== "false") {
    await exec(fs.readFileSync(path.join(root, "db", "seed.sql"), "utf8"));
  }
}

export function isPgError(e: unknown, code: string) {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === code;
}
/** 23P01 = exclusion_violation → the time range overlaps another live booking on that spot. */
export const OVERLAP = "23P01";
export const UNIQUE = "23505";
