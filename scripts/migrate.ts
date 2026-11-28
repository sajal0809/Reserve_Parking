/** Creates/updates the tables in the database at DATABASE_URL (e.g. Supabase) and loads the demo malls. */
import postgres from "postgres";
import { migrate } from "../src/lib/db";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL in .env.local first.");
  const sql = postgres(url, { prepare: false, max: 1 });
  await migrate(
    async (s) => {
      await sql.unsafe(s);
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async (t, p = []) => (await sql.unsafe(t, p as any[])) as any,
  );
  await sql.end();
  console.log("Database is up to date.");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
