// The static files: where they are, the routes they are served on, and the build id their URLs carry.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The served files, found from this module (in `src/server/` or `dist/server/`), not from the current directory. */
export const PUBLIC_DIR = fileURLToPath(new URL("../../public", import.meta.url));

/** The routes the files of `PUBLIC_DIR` are served on, which the pages name with `?v=`. */
export const ASSET_ROUTES = ["/app.css", "/app/*", "/vendor/*", "/icon.svg", "/icons/*"] as const;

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

let version: string | undefined;

/** A short build id: the hash of the page's own files. A new build has new URLs, so the old ones can be kept a year. */
export function assetVersion(): string {
	version ??= hashOf(PUBLIC_DIR);
	return version;
}

/** The hash of every file under `dir` that a page names. */
export function hashOf(dir: string): string {
	const all = (folder: string) => readdirSync(join(dir, folder)).map((name) => join(folder, name));
	const named = ["app.css", "icon.svg", join("vendor", "htmx.min.js"), ...all("app"), ...all("icons")];
	const hash = createHash("sha256");
	for (const file of named.sort()) {
		hash.update(read(join(dir, file)));
	}
	return hash.digest("hex").slice(0, 12);
}
