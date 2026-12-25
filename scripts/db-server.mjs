/**
 * Long-running local PostgreSQL server process (started detached by
 * scripts/db-start.mjs). Keeps the embedded PostgreSQL cluster alive until it
 * is stopped or the database port closes.
 */
import fs from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { loadEnv, dbConfig, portOpen, sleep } from "./env.mjs";

loadEnv();
const cfg = dbConfig();
const logFile = path.join(process.cwd(), "logs", "db.log");
fs.mkdirSync(path.dirname(logFile), { recursive: true });
const log = (msg) => fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${msg}\n`);

const pg = new EmbeddedPostgres({
  databaseDir: cfg.databaseDir,
  user: cfg.user,
  password: cfg.password,
  port: cfg.port,
  persistent: true,
  initdbFlags: ["--encoding=UTF8", "--locale=C"],
  onLog: () => {},
  onError: (e) => log(`error: ${e instanceof Error ? e.message : String(e)}`),
});

let stopping = false;
async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  try {
    await pg.stop();
  } catch {
    // already stopped
  }
  log("stopped");
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

try {
  if (!fs.existsSync(path.join(cfg.databaseDir, "PG_VERSION"))) {
    log("initialising cluster");
    await pg.initialise();
  }
  log(`starting postgres on ${cfg.port}`);
  await pg.start();
  try {
    await pg.createDatabase(cfg.database);
    log(`created database ${cfg.database}`);
  } catch {
    // already exists
  }
  log("ready");
} catch (e) {
  log(`fatal: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}

// Stay alive. Exit if the database port closes (for example after `db:stop`).
let closedChecks = 0;
for (;;) {
  await sleep(2500);
  if (stopping) break;
  if (await portOpen(cfg.port)) {
    closedChecks = 0;
  } else if (++closedChecks >= 3) {
    log("port closed, exiting");
    process.exit(0);
  }
}
