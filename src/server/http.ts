// What every route reads from a request, and how each answers. The live display uses it too: nothing here reaches the
// generation code.

import type { Context as HonoContext } from "hono";
import type { JSX } from "hono/jsx/jsx-runtime";
import type { Bytes, Picture } from "../bank/pictures.ts";
import type { Settings } from "../bank/settings.ts";
import type { Language } from "../shared/language.ts";

/**
 * What every request carries, set before any route runs (`app.tsx`): the person it is from, as SIGN_IN says
 * (`identity.ts`), whether they are the owner, the family's settings, and the language to answer in.
 */
export type Env = { Variables: { person: string; owner: boolean; settings: Settings; language: Language } };
export type Context = HonoContext<Env>;

/** The largest request body read at all, but a picture or a recording: a form of short texts. */
export const MAX_BODY = 64 * 1024;
/** The largest upload: a photo of a phone, as the page sends it, stays well under. */
export const MAX_UPLOAD = 12 * 1024 * 1024;
/** The largest recording: five minutes of what the live display sends. */
export const MAX_RECORDING = 10 * 1024 * 1024;

/** A form field as text, trimmed: empty when absent, a file, or a list. */
export function field(form: Record<string, unknown>, name: string): string {
	const value = form[name];
	return typeof value === "string" ? value.trim() : "";
}

/** A row's id as a route or a form writes it, or `undefined` when it is not one. */
export function idOf(value: string | undefined): number | undefined {
	return value !== undefined && /^[1-9]\d{0,14}$/.test(value) ? Number(value) : undefined;
}

/** Tells htmx to open `path`: it cannot follow a normal redirect from a fetch. */
export function goTo(c: Context, path: string): Response {
	c.header("HX-Redirect", path);
	return c.body(null, 204);
}

/** A whole page: never cached, since a page shows the bank as it is. */
export async function page(c: Context, content: JSX.Element, status: 200 | 403 | 404 | 500 = 200): Promise<Response> {
	c.header("Cache-Control", "no-store");
	return c.html(`<!doctype html>${await content.toString()}`, status);
}

/** Tells htmx to draw the page again. */
export function reload(c: Context): Response {
	c.header("HX-Refresh", "true");
	return c.body(null, 204);
}

/** Tells the page that what was typed is saved: it stays as it is, and says so. */
export function saved(c: Context): Response {
	c.header("HX-Trigger", "saved");
	return c.body(null, 204);
}

/** A picture's bytes. An id's picture never changes, so the browser keeps it. */
export function sendPicture(c: Context, picture: Picture | undefined): Response {
	if (picture === undefined) {
		return c.text("Not found", 404);
	}
	c.header("Cache-Control", "private, max-age=31536000, immutable");
	c.header("Content-Type", picture.type);
	return c.body(picture.data);
}

/** The file a form sends as `name`, or `undefined` when it sends none. */
export async function fileOf(form: Record<string, unknown>, name: string): Promise<Bytes | undefined> {
	const file = form[name];
	return file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : undefined;
}

/** Someone other than the owner asked for what only the owner does. */
export class OwnerOnly extends Error {
	override name = "OwnerOnly";
}

/** Refuses whoever is not the owner. */
export function ownerOnly(c: Context): void {
	if (!c.get("owner")) {
		throw new OwnerOnly("only the owner changes this");
	}
}
