// The HTTP app: who each request is from and what it may send, the security headers, the static files, the studio, the
// live display, and what a request that fails gets.

import type { HttpBindings } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { compress } from "hono/compress";
import { NameTaken, Refused } from "../bank/refused.ts";
import { readSettings } from "../bank/settings.ts";
import { config } from "../config.ts";
import { t } from "../i18n.ts";
import { Unmatched } from "../live/unmatched.ts";
import { type Language, preferredLanguage } from "../shared/language.ts";
import type { Send } from "../shared/request.ts";
import { MessagePage } from "../ui/message.tsx";
import { MANIFEST, STARTS } from "../ui/page.tsx";
import { ASSET_ROUTES, assetVersion, isAssetPath, PUBLIC_DIR } from "./assets.ts";
import { type Context, type Env, MAX_BODY, MAX_RECORDING, MAX_UPLOAD, OwnerOnly, page } from "./http.ts";
import { accessIdentity, headerIdentity, type Identify, localIdentity } from "./identity.ts";
import { manifestOf } from "./manifest.ts";
import { liveRoutes } from "./routes/live.tsx";
import { studioRoutes } from "./routes/studio.tsx";
import type { Services } from "./services.ts";

/**
 * Only the app's own files run and load: no CDN, no inline script or style, and no other site in a frame. The `data:`
 * pictures are Basecoat's own icons, in its stylesheet.
 */
const POLICY =
	"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
	"base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";

/** Who each request is from, as SIGN_IN says (`identity.ts`). */
function identityOf(signIn: typeof config.signIn): Identify {
	switch (signIn.mode) {
		case "access":
			return accessIdentity(signIn);
		case "header":
			return headerIdentity(signIn, config.ownerEmail);
		case "local":
			return localIdentity(config.ownerEmail);
	}
}

/** Whether a request opens a page, rather than being a script's or htmx's. */
const isNavigation = (c: Context) =>
	c.req.method === "GET" &&
	c.req.header("hx-request") !== "true" &&
	(c.req.header("accept") ?? "").includes("text/html");

/** What may come with a picture: what is uploaded, and the form of a person or of a place, to draw theirs from it. */
const WITH_A_PICTURE = /^\/studio\/(upload|(family\/(adults|siblings)|places)\/\w+$)/;

/** The largest body a request to `path` may have. */
function bodyMax(path: string): number {
	if (path === "/live/hear" || path === "/studio/hear") {
		return MAX_RECORDING;
	}
	return WITH_A_PICTURE.test(path) ? MAX_UPLOAD : MAX_BODY;
}

export type AppOptions = {
	identify?: Identify;
	owner?: string;
	/** What carries the requests that hear what is said, and those that match it to a card. */
	send?: Send;
};

/** The app on the services' database. `identify` says who each request is from, by default as SIGN_IN says (`identity.ts`). */
export function createApp(services: Services, options: AppOptions = {}): Hono<Env> {
	const { db, spending, providers } = services;
	const app = new Hono<Env>();
	const identify = options.identify ?? identityOf(config.signIn);
	const owner = options.owner ?? config.ownerEmail;
	const languageOf = (c: Context): Language =>
		readSettings(db).interfaceLanguage ?? preferredLanguage(c.req.header("accept-language"));

	app.use("*", compress());
	app.use("*", async (c, next) => {
		await next();
		c.header("Content-Security-Policy", POLICY);
		c.header("X-Content-Type-Options", "nosniff");
		c.header("Referrer-Policy", "no-referrer");
		// Each asset's address carries the build id, so it is kept for a year. A refusal never is.
		if (isAssetPath(c.req.path) && c.res.ok) {
			c.header(
				"Cache-Control",
				c.req.query("v") === assetVersion() ? "public, max-age=31536000, immutable" : "no-cache",
			);
		}
	});
	// Writes only accept requests with this header: a browser cannot send one of its own cross-site without CORS, so
	// another site cannot make this one write. Every method but a read is a write.
	app.use("*", async (c, next) => {
		const read = c.req.method === "GET" || c.req.method === "HEAD";
		if (!read && c.req.header("hx-request") !== "true") {
			return c.text("Bad request", 400);
		}
		await next();
	});
	app.get("/healthz", (c) => c.text("ok"));
	// Every other request names its person. One that names nobody is refused before any route: the sign-in lets nobody
	// through unnamed, so it came another way in. Someone it names who is not in the family is told so.
	app.use("*", async (c, next) => {
		const peer = (c.env as Partial<HttpBindings> | undefined)?.incoming?.socket.remoteAddress;
		const person = await identify(c.req.raw, peer);
		if (person === undefined) {
			return c.text("Forbidden", 403);
		}
		if (typeof person !== "string") {
			if (isAssetPath(c.req.path)) {
				return next();
			}
			if (!isNavigation(c)) {
				return c.text("Forbidden", 403);
			}
			const values = { email: person.outsider };
			return page(
				c,
				<MessagePage language={languageOf(c)} title="notFamilyTitle" text="notFamily" values={values} />,
				403,
			);
		}
		const settings = readSettings(db);
		c.set("person", person);
		c.set("owner", person === owner);
		c.set("settings", settings);
		c.set("language", settings.interfaceLanguage ?? preferredLanguage(c.req.header("accept-language")));
		await next();
	});
	app.use("*", (c, next) =>
		bodyLimit({ maxSize: bodyMax(c.req.path), onError: () => c.text(t(c.get("language"), "tooLarge"), 413) })(c, next),
	);
	for (const route of ASSET_ROUTES) {
		app.use(route, serveStatic({ root: PUBLIC_DIR }));
		// An asset that is not there ends here: no route is reached by someone outside the family.
		app.all(route, (c) => c.text("Not found", 404));
	}

	app.get("/", (c) => c.redirect("/studio"));
	app.get(MANIFEST, (c) => {
		c.header("Cache-Control", "no-cache");
		c.header("Content-Type", "application/manifest+json");
		const start = STARTS.find((path) => path === c.req.query("start")) ?? "/studio";
		return c.body(JSON.stringify(manifestOf(c.get("settings").appName, c.get("language"), start)));
	});
	const { send } = options;
	const unmatched = new Unmatched();
	studioRoutes(app, services, { unmatched, send });
	liveRoutes(app, {
		db,
		spending,
		transcription: providers.transcription,
		matcher: providers.matcher,
		unmatched,
		send,
	});

	app.notFound((c) => {
		const context = c as Context;
		return isNavigation(context)
			? page(context, <MessagePage language={languageOf(context)} title="notFoundTitle" text="notFound" home />, 404)
			: c.text("Not found", 404);
	});
	app.onError((error, c) => {
		if (error instanceof OwnerOnly) {
			return c.text(t(languageOf(c), "ownerOnly"), 403);
		}
		if (error instanceof Refused) {
			// The page then offers to send it again with `replace` (`studio.js`).
			const status = error instanceof NameTaken ? 409 : 422;
			return c.text(t(languageOf(c), error.text, error.values), status);
		}
		console.error("a request failed", error);
		return isNavigation(c)
			? page(c, <MessagePage language={languageOf(c)} title="errorTitle" text="errorText" home />, 500)
			: c.text(t(languageOf(c), "error"), 500);
	});
	return app;
}
