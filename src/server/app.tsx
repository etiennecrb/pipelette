// The HTTP app: the security headers, the static files and the routes of every page.

import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { Page } from "../ui/page.tsx";
import { ASSET_ROUTES, assetVersion, isAssetPath, PUBLIC_DIR } from "./assets.ts";

/** Only the app's own files run and load: no CDN, no inline script or style, and no other site in a frame. */
const POLICY =
	"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self'; " +
	"base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";

export function createApp(): Hono {
	const app = new Hono();
	const version = assetVersion();
	app.use("*", compress());
	app.use("*", async (c, next) => {
		await next();
		c.header("Content-Security-Policy", POLICY);
		c.header("X-Content-Type-Options", "nosniff");
		c.header("Referrer-Policy", "no-referrer");
		// Each asset's address carries the build id, so it is kept for a year. A refusal never is.
		if (isAssetPath(c.req.path) && c.res.ok) {
			c.header("Cache-Control", c.req.query("v") === version ? "public, max-age=31536000, immutable" : "no-cache");
		}
	});
	app.get("/healthz", (c) => c.text("ok"));
	for (const route of ASSET_ROUTES) {
		app.use(route, serveStatic({ root: PUBLIC_DIR }));
	}
	app.get("/", (c) =>
		c.html(
			<Page title="Pipelette" language="en" assetVersion={version}>
				<h1>Pipelette</h1>
			</Page>,
		),
	);
	return app;
}
