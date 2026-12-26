// The process: it serves the app, and stops when it is told to.

import { serve } from "@hono/node-server";
import { config } from "../config.ts";
import { createApp } from "./app.tsx";

const server = serve({ fetch: createApp().fetch, port: config.port, hostname: config.host }, (info) => {
	console.log(`pipelette listening on http://${info.address}:${info.port}`);
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
	process.once(signal, () => server.close(() => process.exit(0)));
}
