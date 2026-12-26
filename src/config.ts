// The configuration: every setting read from the environment, here alone, once, as the process starts. One that is
// wrong stops the start with its name.

import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const env = process.env;

/** The app's own folder: this file sits one level below it, in `src/` or in `dist/`. */
export const appDir = fileURLToPath(new URL("..", import.meta.url));

/** A variable as set: trimmed, and unset when empty. */
function setting(name: string): string | undefined {
	return env[name]?.trim() || undefined;
}

/** PORT as a number; 0 lets the system pick a free port. A typo stops the start instead of becoming NaN. */
function portOf(value: string | undefined): number {
	if (value === undefined) {
		return 8080;
	}
	const port = Number(value);
	if (!/^\d+$/.test(value) || port > 65_535) {
		throw new Error(`PORT must be a whole number from 0 to 65535, got "${value}"`);
	}
	return port;
}

/** Where an instance keeps its database: the app's own `data/` unless set. */
const dataDir = resolve(setting("DATA_DIR") ?? join(appDir, "data"));

export const config = {
	port: portOf(setting("PORT")),
	/** The interface to listen on: loopback unless HOST says otherwise. */
	host: setting("HOST") ?? "127.0.0.1",
	dataDir,
} as const;
