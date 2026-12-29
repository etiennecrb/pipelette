// The process: it opens the database, serves the app, and stops when it is told to.

import { serve } from "@hono/node-server";
import { config } from "../config.ts";
import { Database, lockData } from "../db/database.ts";
import { dropOldLoans } from "../generate/batches.ts";
import { renewStyle } from "../recipe/style.ts";
import { createApp } from "./app.tsx";
import { services } from "./services.ts";

const HOUR_MS = 60 * 60 * 1000;
const unlock = lockData(config.dataDir);
const db = new Database(config.databasePath);
// Before anything is drawn. What was under way keeps the style it was asked for in.
renewStyle(db);
const app = services(db, config.providers, config.timeZone);
app.harness.resume();
dropOldLoans(db);
const cleaning = setInterval(() => dropOldLoans(db), HOUR_MS);
const server = serve({ fetch: createApp(app).fetch, port: config.port, hostname: config.host }, (info) => {
	console.log(`pipelette listening on http://${info.address}:${info.port}`);
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
	process.once(signal, () => {
		clearInterval(cleaning);
		server.close(() => {
			db.close();
			unlock();
			process.exit(0);
		});
	});
}
