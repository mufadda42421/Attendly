/**
 * Stops the local embedded PostgreSQL server. Data stays in ./.pgdata.
 *
 * Usage: npm run db:stop
 */
import fs from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const root = process.cwd();
const envFile = path.join(root, ".env");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"#]*)"?\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

const pg = new EmbeddedPostgres({
  databaseDir: path.join(root, ".pgdata"),
  user: process.env.PG_USER || "postgres",
  password: process.env.PG_PASSWORD || "postgres",
  port: Number(process.env.PG_PORT || 5433),
  persistent: true,
  onLog: () => {},
  onError: () => {},
});

try {
  await pg.stop();
  console.log("Local PostgreSQL stopped.");
} catch {
  console.log("Local PostgreSQL is not running.");
}
process.exit(0);
