// The static files: where they are, the routes they are served on, and the build id their URLs carry.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The served files, found from this module (in `src/server/` or `dist/server/`), not from the current directory. */
export const PUBLIC_DIR = fileURLToPath(new URL("../../public", import.meta.url));

/** The routes the files of `PUBLIC_DIR` are served on, which the pages name with `?v=`. */
export const ASSET_ROUTES = ["/app.css", "/app/*", "/vendor/*", "/icon.svg"] as const;

/** Whether `path` is one of the assets (`ASSET_ROUTES`). */
export function isAssetPath(path: string): boolean {
	return ASSET_ROUTES.some((route) => (route.endsWith("*") ? path.startsWith(route.slice(0, -1)) : path === route));
}

/** A file's bytes, or nothing when it is not built yet: the page still renders. */
function read(path: string): Buffer {
	try {
		return readFileSync(path);
	} catch {
		return Buffer.from("missing");
	}
}

function scripts(): string[] {
	return readdirSync(join(PUBLIC_DIR, "app"))
		.sort()
		.map((name) => join(PUBLIC_DIR, "app", name));
}

let version: string | undefined;

/** A short build id: the hash of the page's own files. A new build has new URLs, so the old ones can be kept a year. */
export function assetVersion(): string {
	version ??= hashOfFiles();
	return version;
}

function hashOfFiles(): string {
	const hash = createHash("sha256");
	for (const file of [join(PUBLIC_DIR, "app.css"), join(PUBLIC_DIR, "vendor", "htmx.min.js"), ...scripts()]) {
		hash.update(read(file));
	}
	return hash.digest("hex").slice(0, 12);
}
