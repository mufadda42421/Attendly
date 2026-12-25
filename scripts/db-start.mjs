/**
 * Starts the local embedded PostgreSQL server in the background (detached) and
 * makes sure the Attendly database exists. Data is stored in ./.pgdata.
 *
 * Usage: npm run db:start
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadEnv, dbConfig, portOpen, sleep } from "./env.mjs";

loadEnv();
const cfg = dbConfig();

if (await portOpen(cfg.port)) {
  console.log(`PostgreSQL is already running on 127.0.0.1:${cfg.port}.`);
  process.exit(0);
}

const dir = path.dirname(fileURLToPath(import.meta.url));
const logFile = path.join(process.cwd(), "logs", "db.log");
fs.mkdirSync(path.dirname(logFile), { recursive: true });

console.log("Starting local PostgreSQL in the background ...");
const child = spawn(process.execPath, [path.join(dir, "db-server.mjs")], {
  detached: true,
  stdio: "ignore",
  windowsHide: true,
  cwd: process.cwd(),
});
child.unref();

const started = Date.now();
while (Date.now() - started < 90000) {
  await sleep(700);
  if (await portOpen(cfg.port)) {
    // Give the server a moment to finish creating the database.
    await sleep(1200);
    console.log(`PostgreSQL is ready on 127.0.0.1:${cfg.port} (database "${cfg.database}").`);
    process.exit(0);
  }
}

console.error(`PostgreSQL did not start in time. See ${logFile} for details.`);
process.exit(1);
